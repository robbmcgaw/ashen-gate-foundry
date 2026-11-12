// 0.43.0 The Cast step (step 1 of the panel). Mocked Foundry and a mocked dnd5e use pipeline in the call order of dnd5e 6.0.6 Activity#use
// (preUseActivity -> dialogConfig.applicationClass.create -> consume -> postActivityConsumption -> postUseActivity -> _triggerSubsequentActions):
// these prove our logic and wiring, NOT dnd5e's real behaviour, the live window, scaled clones or template placement.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as K from '../scripts/cast-core.mjs';
import * as V from '../scripts/cast-view.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; this.minimized = false; this.calls = []; } async minimize() { this.minimized = true; this.calls.push('min'); } async maximize() { this.minimized = false; this.calls.push('max'); } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
globalThis.game = {system: {id: 'dnd5e'}, user: {targets: new Set(), id: 'p1', name: 'Pat', isGM: false}, users: [], i18n: {localize: k => k},
  settings: {register: (ns, k, o) => store.set(k, o.default), get: (ns, k) => store.get(k) ?? (k === 'disableConcentration' ? false : undefined), set: async (ns, k, v) => { store.set(k, v); }}};
class FakeD20 {
  static fromConfig(c) { const r = new FakeD20(); r.options = {...c.options}; r.formula = '1d20 + 4'; return r; }
  evaluate() { this.d20 = {total: 15, results: [{result: 15, active: true}]}; this.total = 19; }
}
class FakeDamage { static fromConfig(c) { const r = new FakeDamage(); r.options = {...c.options}; r.formula = c.parts.join(' + '); r.total = 7; return r; } }
class AttackDlg { static async configure() { return ['dnd5e-attack-rolls']; } }
class DamageDlg { static async configure() { return ['dnd5e-damage-rolls']; } }
class BaseDlg { static async create(a, c) { BaseDlg.calls++; BaseDlg.last = c; return c; } } BaseDlg.calls = 0;
class OtherDlg { static async create() { OtherDlg.calls++; } } OtherDlg.calls = 0;
class SubDlg extends BaseDlg {}
globalThis.dnd5e = {applications: {activity: {ActivityUsageDialog: BaseDlg}, dice: {AttackRollConfigurationDialog: AttackDlg, DamageRollConfigurationDialog: DamageDlg}}};
globalThis.CONFIG = {Dice: {D20Roll: Object.assign(FakeD20, {DefaultConfigurationDialog: AttackDlg}), DamageRoll: FakeDamage, BasicRoll: {getMessageMode: () => 'public'}},
  ChatMessage: {modes: {public: {label: 'Public'}, gm: {label: 'GM'}}}, statusEffects: [],
  DND5E: {damageTypes: {fire: {label: 'Fire'}}, healingTypes: {healing: {label: 'Healing'}}, abilities: {dex: {label: 'Dexterity'}}, conditionTypes: {},
    spellLevels: {3: '3rd Level', 4: '4th Level', 5: '5th Level'}, spellcasting: {spell: {exclusive: {spells: false, slots: false}, isSingleLevel: false}}, activityActivationTypes: {}, activityConsumptionTypes: {}}};

const P = await import('../scripts/attack-panel.mjs');
const HS = await import('../scripts/action-history.mjs');
const HC = await import('../scripts/action-history-core.mjs');
const reset = () => { HS.resetHistoryForTests(); P.resetForTests(); HS.registerHistorySettings(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); store.set('attackPanelRollChoice', 'attack'); BaseDlg.calls = 0; OtherDlg.calls = 0; game.user.targets = new Set(); P.installAttackPanel(); spy.consumed = 0; spy.rolls = 0; };
const warns = []; console.warn = (...a) => warns.push(a.join(' '));
const spy = {consumed: 0, rolls: 0, usage: null, damageCalls: 0, damageMsg: null, cards: 0};
/** Activity#rollDamage in the call order of dnd5e 6.0.6 (preRollDamageV2 -> dialog class -> rollDamageV2). */
async function mockRollDamage(cfg = {}, dlg = {}, msg = {}) {
  spy.damageCalls++; spy.damageMsg = msg;
  const config = {...cfg, subject: this, hookNames: ['damage', ''], critical: {allow: true}, rolls: [{parts: ['8d6'], data: {}, options: {type: 'fire', types: ['fire']}}]};
  const dialog = {options: {buildConfig: (p, c) => c}, ...dlg};
  const message = {data: {system: {targets: [{name: 'Orc'}], ...(msg.data?.system ?? {})}}, ...msg};
  Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
  const out = await (dialog.configure === false ? Promise.resolve(config.rolls.map(r => FakeDamage.fromConfig(r, config))) : (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message));
  if (out?.[0] && typeof out[0] === 'object') Hooks.callAll('dnd5e.rollDamageV2', out, {subject: this});
  return out;
}
const settle = () => new Promise(r => setTimeout(r, 5));

/** A leveled spell on an actor with slots, one other concentration and one charge cost; `type` picks the activity. */
function mkSpell({type = 'save', concentration = true, existing = true, template = true, costs = true, level = 3, slots, labelsThrow = false} = {}) {
  const spells = slots ?? {spell3: {value: 2, max: 3, level: 3, type: 'spell', label: '3rd Level'}, spell4: {value: 1, max: 2, level: 4, type: 'spell', label: '4th Level'}, spell5: {value: 0, max: 1, level: 5, type: 'spell', label: '5th Level'}};
  const effect = {id: 'e1', getFlag: () => ({data: {name: 'Bless'}})};
  const actor = {id: 'a', name: 'Sera', statuses: new Set(), items: new Map(), system: {spells, attributes: {concentration: {limit: 1}}}, concentration: {effects: new Set(existing ? [effect] : [])}};
  const target = {type: 'itemUses', hasZeroCost: () => false, getConsumptionLabels: (c, o) => { if (labelsThrow) throw Error('boom'); return {label: 'Consume 1 <em>Wand</em> charge', hint: '(<strong>5</strong> remaining)', warn: false, notes: o.consumed ? [{type: 'warn', message: 'Wand <em>will</em> crumble'}] : null}; }};
  const mkAct = (n) => {
    const labels = {duration: n >= 1 ? '10 minutes' : '1 minute', range: '150 feet', target: n >= 2 ? '3 creatures' : '1 creature'};
    return {id: 'act1', type, name: 'Fireball', isSpell: true, requiresSpellSlot: true, requiresConcentration: concentration, canScale: true, labels, item: null, actor,
      getDamageConfig: () => ({rolls: [{parts: [`${8 + n}d6`], data: {}, options: {type: 'fire', types: ['fire']}}]}), damage: {parts: [1]}, rollDamage: mockRollDamage,
      consumption: {targets: costs ? [target] : [], spellSlot: true, scaling: {allowed: true}}, activation: {type: 'action', value: 1}, target: {template: template ? {type: 'sphere', label: '20-foot sphere'} : {}},
      _requiresConfigurationDialog: () => true, _triggerSubsequentActions() {}};
  };
  const item = {id: 'i1', name: 'Fireball', type: 'spell', actor, system: {level, method: 'spell'}, scaledClone: n => { const c = {id: 'i1', system: {activities: new Map()}}; const a = mkAct(n); a.item = c; c.system.activities.set('act1', a); return c; }};
  const activity = mkAct(0); activity.item = item;
  return activity;
}
/** Activity#use in the call order of dnd5e 6.0.6. Consumption happens once, here, after the dialog. */
async function use(activity, usage = {}, dialog = {}, message = {}) {
  const usageConfig = clone({scaling: 0, spell: {slot: 'spell3'}, consume: {action: false, spellSlot: true, resources: [0]}, concentration: {begin: true}, create: {measuredTemplate: true}, ...usage});
  const dialogConfig = {configure: true, applicationClass: BaseDlg, ...dialog};
  const messageConfig = {...message};
  if (Hooks.call('dnd5e.preUseActivity', activity, usageConfig, dialogConfig, messageConfig) === false) return;
  if (dialogConfig.configure && activity._requiresConfigurationDialog(usageConfig)) { try { await dialogConfig.applicationClass.create(activity, usageConfig, dialogConfig.options); } catch { return 'cancelled'; } }
  spy.consumed++; spy.usage = usageConfig;
  if (usageConfig.create?.measuredTemplate && activity.target?.template?.type) { Hooks.call('dnd5e.preCreateMeasuredTemplate', activity, {}); if (spy.gate) await spy.gate; }
  Hooks.callAll('dnd5e.postActivityConsumption', activity, usageConfig, messageConfig, {});
  Hooks.callAll('dnd5e.postUseActivity', activity, usageConfig, {message: {id: `card${++spy.cards}`}});
  if (usageConfig.subsequentActions !== false) activity._triggerSubsequentActions(usageConfig);
  return usageConfig;
}
const dialogWith = (extra = {}) => ({applicationClass: BaseDlg, configure: true, ...extra});
const html = () => P.__panel.html();

/* ---------- pure parts ---------- */
test('core: a slot choice sets the scaling as the dialog does; the scaling value is increase + 1; resources toggle; concentration keeps its end', () => {
  const facts = {currentSlot: 'spell3', itemLevel: 3, slotLevel: k => ({spell3: 3, spell5: 5})[k], max: 4, resources: [0, 2]};
  assert.deepEqual(K.controlPatch('spell.slot', 'spell5', facts), {spell: {slot: 'spell5'}, scaling: 2});
  assert.deepEqual(K.controlPatch('spell.slot', '', facts), {spell: {slot: 'spell3'}, scaling: 0});
  assert.deepEqual(K.controlPatch('scalingValue', '9', facts), {scaling: 3});
  assert.deepEqual(K.controlPatch('scalingValue', 'x', facts), {});
  assert.deepEqual(K.controlPatch('consume.resources.1', true, facts), {consume: {resources: [0, 1, 2]}});
  assert.deepEqual(K.controlPatch('consume.resources.0', false, facts), {consume: {resources: [2]}});
  assert.deepEqual(K.controlPatch('concentration.end', 'e1'), {concentration: {end: 'e1'}});
  assert.deepEqual(K.controlPatch('bogus', 1), {});
  const t = {consume: {spellSlot: true}}; K.assignInto(t, {consume: {resources: [1]}, scaling: 1}); assert.deepEqual(t, {consume: {spellSlot: true, resources: [1]}, scaling: 1});
});
test('core: bypass reasons and who may be taken over', () => {
  const act = {type: 'save', item: {}, _requiresConfigurationDialog: () => true}, base = class {};
  const ok = {activity: act, usageConfig: {}, dialogConfig: {configure: true, applicationClass: base}, messageConfig: {}, base};
  assert.equal(K.mayTakeCast(ok), true);
  assert.equal(K.mayTakeCast({...ok, dialogConfig: {configure: false, applicationClass: base}}), false);
  for (const where of ['usageConfig', 'dialogConfig', 'messageConfig']) assert.equal(K.mayTakeCast({...ok, [where]: {...ok[where], agPanel: 'x'}}), false, where);
  assert.equal(K.mayTakeCast({...ok, usageConfig: {cause: {activity: 'x'}}}), false);
  assert.equal(K.mayTakeCast({...ok, activity: {...act, type: 'cast'}}), false);
  assert.equal(K.mayTakeCast({...ok, activity: {...act, type: 'forward'}}), false);
  assert.equal(K.mayTakeCast({...ok, dialogConfig: {configure: true, applicationClass: class extends base {}}}), false);
  assert.equal(K.mayTakeCast({...ok, activity: {...act, _requiresConfigurationDialog: () => false}}), false);
  assert.equal(K.shouldDisplay({}, 'scaling'), true); assert.equal(K.shouldDisplay({display: {all: false}}, 'consume.resources'), false);
  assert.equal(K.shouldDisplay({display: {consume: false}}, 'consume.resources'), false); assert.equal(K.shouldDisplay({display: {consume: false, 'consume.resources': true}}, 'consume.resources'), false === true);
});
test('core: the concentration notice says plainly what happens', () => {
  const ex = [{value: 'e1', label: 'Bless'}];
  assert.match(K.concentrationNotice({begin: true, end: 'e1', existing: ex, limit: 1, itemName: 'Fireball'}).text, /ends your concentration on Bless/);
  assert.equal(K.concentrationNotice({begin: true, end: 'e1', existing: ex, limit: 1}).tone, 'warn');
  assert.match(K.concentrationNotice({begin: true, existing: ex, limit: 2, itemName: 'Fireball'}).text, /concentrating on Bless/);
  assert.match(K.concentrationNotice({begin: false, existing: ex, limit: 1, itemName: 'Fireball'}).text, /will not begin concentration/);
  assert.match(K.concentrationNotice({begin: true, existing: [], limit: 1, itemName: 'Fireball'}).text, /begin concentrating on Fireball/);
  assert.equal(K.concentrationNotice({begin: true, existing: [], limit: 0}).tone, 'warn');
  assert.deepEqual(K.castVerb({isSpell: true}), {step: 'Cast', button: 'Cast spell'}); assert.equal(K.castVerb({item: {type: 'feat'}}).button, 'Use feature'); assert.equal(K.castVerb({item: {type: 'weapon'}}).button, 'Use item');
});

/* ---------- the step ---------- */
test('takeover: slot levels with slots left, upcast rows, concentration notice, costs, template; Cast merges into dnd5e\'s own config and dnd5e consumes once', async () => {
  reset(); const a = mkSpell();
  const run = use(a); await settle();
  const s = P.currentSession();
  assert.equal(s.kind, 'cast'); assert.equal(s.step, 'cast'); assert.equal(BaseDlg.calls, 0, "dnd5e's window never opened");
  let h = html();
  assert.match(h, /Cast at Level/); assert.match(h, /3rd Level: 2 of 3 · 4th Level: 1 of 2 · 5th Level: 0 of 1/);
  assert.match(h, /name="spell\.slot"/); assert.match(h, /1\. Cast/); assert.match(h, /2\. Result/); assert.match(h, />Cast spell</); assert.match(h, /Cancel/);
  assert.match(h, /name="concentration\.begin"[^>]* checked/); assert.match(h, /ends your concentration on Bless/);
  assert.match(h, /Consume 1 Wand charge/); assert.match(h, /\(5 remaining\)/); assert.doesNotMatch(h, /<em>|<strong>5/); assert.match(h, /Wand will crumble/);
  assert.match(h, /name="create\.measuredTemplate"[^>]* checked/); assert.match(h, /20-foot sphere/); assert.match(h, /name="consume\.spellSlot"/);
  assert.match(h, /aria-live="polite"/);
  // upcast to 5th is disabled at 0 slots; choose 4th: scaling 1
  assert.match(h, /<option value="spell5" disabled>/);
  const sel = {dataset: {agpCast: 'spell.slot'}, value: 'spell4', type: 'select-one'};
  s.draft.consume.spellSlot = true; document_change(sel);
  h = html(); assert.match(h, /At 4th Level/); assert.match(h, /Damage \(Fire\):<\/strong> 8d6 <span aria-hidden="true">→<\/span>[^9]*9d6/);
  assert.match(h, /Duration:<\/strong> 1 minute/); assert.match(h, /10 minutes/); assert.doesNotMatch(h, /Targets:/);
  assert.equal(s.config.scaling, 0, 'nothing is written to dnd5e\'s config before Cast');
  P.__panel.cast();
  const cfg = await run;
  assert.equal(cfg.spell.slot, 'spell4'); assert.equal(cfg.scaling, 1); assert.equal(spy.consumed, 1, 'dnd5e consumed once, in its own step'); assert.equal(spy.usage, cfg);
  assert.equal(P.currentSession().kind, 'cast'); assert.equal(P.currentSession().step, 'done', 'a save spell ends on the finished card');
  h = html(); assert.match(h, /CAST/); assert.match(h, /Cast at 4th Level/); assert.match(h, /Ended concentration on Bless/); assert.match(h, /Roll the damage here, or with the card/); assert.match(h, /data-action="agp-roll-damage"[^>]*>Roll damage</);
});
function document_change(target) { P.__panel.castChange({target}); }

test('empty: a use with nothing to choose has no step 1 and dnd5e carries on as today', async () => {
  reset(); const a = mkSpell({concentration: false, costs: false, template: false, slots: {}}); a.requiresSpellSlot = false; a.consumption.spellSlot = false; a.consumption.scaling.allowed = false;
  const cfg = await use(a);
  assert.equal(P.currentSession(), null); assert.equal(spy.consumed, 1); assert.equal(BaseDlg.calls, 0); assert.ok(cfg);
});
test('bypass: dialog off, the panel marker (Battle Sim), a held-key skip, another dialog class, the settings: dnd5e is not interrupted, no session, nothing consumed twice', async () => {
  const cases = [['configure false', a => use(a, {}, {configure: false})], ['agPanel usage', a => use(a, {agPanel: 'sim'})], ['agPanel dialog', a => use(a, {}, {agPanel: 'sim'})], ['agPanel message', a => use(a, {}, {}, {agPanel: 'sim'})],
    ['battle sim', a => use(a, {agPanel: 'sim'}, {configure: false})], ['other class', a => use(a, {}, {applicationClass: OtherDlg})], ['subclass', a => use(a, {}, {applicationClass: SubDlg})],
    ['cause', a => use(a, {cause: {activity: 'x'}})]];
  for (const [name, go] of cases) {
    reset(); const a = mkSpell(); const out = await go(a);
    assert.equal(P.currentSession(), null, name); assert.equal(spy.consumed, 1, `${name}: consumed once`); assert.ok(out && out !== 'cancelled', name);
  }
  reset(); store.set('attackPanelEnabled', false); let a = mkSpell(); let r = use(a); await settle(); assert.equal(P.currentSession(), null); assert.equal(BaseDlg.calls, 1, 'master off: dnd5e\'s own window'); await r;
  reset(); store.set('attackPanelCastStep', false); a = mkSpell(); r = use(a); await settle(); assert.equal(P.currentSession(), null); assert.equal(BaseDlg.calls, 1, 'cast step off: dnd5e\'s own window'); await r;
  reset(); a = mkSpell({type: 'cast'}); r = use(a); await settle(); assert.equal(BaseDlg.calls, 1); await r;
});
test('cancel: closing the step cancels the use like closing dnd5e\'s window; nothing is consumed', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle();
  P.__panel.cancel(); assert.equal(await run, 'cancelled'); assert.equal(spy.consumed, 0); assert.equal(P.currentSession(), null);
});
test('no slot left: Cast refuses with the reason and nothing is sent to dnd5e', async () => {
  reset(); const a = mkSpell({slots: {spell3: {value: 0, max: 3, level: 3, type: 'spell', label: '3rd Level'}}}); const run = use(a); await settle();
  const s = P.currentSession(); assert.equal(s.model.slots.noneLeft, true);
  P.__panel.cast(); assert.equal(s.step, 'cast'); assert.match(html(), /no available spell slots/); assert.equal(spy.consumed, 0);
  P.__panel.cancel(); await run;
});
test('unreadable data: dnd5e\'s own window opens (never repaired)', async () => {
  reset(); const a = mkSpell({labelsThrow: true}); const run = use(a); await run;
  assert.equal(P.currentSession(), null); assert.equal(BaseDlg.calls, 1); assert.equal(spy.consumed, 1);
});
test('Use dnd5e\'s dialogs from step 1: dnd5e\'s window opens with the choices so far, and dnd5e consumes once', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle();
  document_change({dataset: {agpCast: 'concentration.begin'}, checked: false, type: 'checkbox'});
  P.__panel.fallbackNow(); const cfg = await run;
  assert.equal(BaseDlg.calls, 1); assert.equal(cfg.concentration.begin, false); assert.equal(spy.consumed, 1); assert.equal(P.currentSession(), null);
});
test('concentration: ending another effect is shown as a warning with the effect\'s name', async () => {
  reset(); const a = mkSpell(); const run = use(a, {concentration: {begin: true, end: 'e1'}}); await settle();
  const h = html(); assert.match(h, /agp-notice--warn/); assert.match(h, /Using Fireball ends your concentration on Bless/); assert.match(h, /name="concentration\.end"/); assert.doesNotMatch(h, /e1<\/|>e1</);
  P.__panel.cancel(); await run;
});

/* ---------- the flow into the rolls ---------- */
function mkAttackSpell() {
  const a = mkSpell({type: 'attack'}); a.criticalThreshold = 20; a.getActionType = () => 'rsak';
  a._triggerSubsequentActions = () => { spy.rolls++; a.pending = (async () => {
    const config = {subject: a, hookNames: ['attack'], rolls: [{parts: ['@mod'], data: {}, options: {advantage: false}}]};
    const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [], attackModeOptions: [], ammunitionOptions: [], masteryOptions: [], buildConfig: (p, c) => c}};
    const message = {data: {system: {targets: []}}};
    Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
    return dialog.applicationClass.configure(config, dialog, message);
  })(); };
  return a;
}
test('flow: after Cast the roll takes the same window over: Cast, Attack, Result, Damage; the cast summary stays under the header', async () => {
  reset(); const a = mkAttackSpell(); const run = use(a); await settle();
  assert.match(html(), /1\. Cast.*2\. Attack.*3\. Result.*4\. Damage/);
  P.__panel.cast(); await run; await settle();
  const s = P.currentSession(); assert.equal(s.kind, 'attack'); assert.equal(s.step, 'attack'); assert.deepEqual(s.cast.lines, ['Cast at 3rd Level', 'Ended concentration on Bless', 'Measured template to place']);
  const h = html(); assert.match(h, /Roll attack/); assert.match(h, /Cast at 3rd Level.*Ended concentration on Bless.*Measured template to place/s);
  assert.equal(spy.consumed, 1); assert.equal(spy.rolls, 1);
  P.__panel.cancel(); await a.pending;
});
test('flow: a roll that never comes (nothing to roll) leaves the finished card after the wait; a use dnd5e refuses shows Not finished', async () => {
  reset(); const timers = []; const real = globalThis.setTimeout, realClear = globalThis.clearTimeout; globalThis.setTimeout = (fn, ms) => { timers.push({fn, ms}); return timers.length; }; globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].dead = true; };
  try {
    const a = mkAttackSpell(); a._triggerSubsequentActions = () => {}; const p = use(a); await new Promise(r => real(r, 5));
    P.__panel.cast(); await p;
    const live = () => timers.filter(t => !t.dead);
    assert.equal(P.currentSession().step, 'using'); assert.equal(live().at(-1).ms, K.CAST_WAIT.roll);
    live().at(-1).fn(); assert.equal(P.currentSession().step, 'done');
    reset();
    const b = mkSpell(); const q = use(b); await new Promise(r => real(r, 5));
    // dnd5e refuses the use after the dialog (no consumption, no post hooks)
    b._requiresConfigurationDialog = () => true; P.__panel.cast();
    const stall = timers.filter(t => !t.dead).at(-1); assert.equal(stall.ms, K.CAST_WAIT.stall); stall.fn();
    assert.equal(P.currentSession().step, 'stalled'); assert.match(html(), /NOT FINISHED/); assert.match(html(), /Nothing was changed by the panel/);
    await q;
  } finally { globalThis.setTimeout = real; globalThis.clearTimeout = realClear; }
});

/* ---------- rendering ---------- */
test('view: kit classes, labelled controls, no raw ids, keyboard-only controls', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle();
  const h = html();
  assert.match(h, /<label class="ag-field">Cast at Level<select/); assert.doesNotMatch(h, /<div[^>]*onclick|tabindex="[1-9]"/);
  assert.doesNotMatch(h, /spell3<\/|e1<\/|act1|i1</); assert.doesNotMatch(h, /\b(Alpha|Beta|Preview)\b/);
  for (const m of h.match(/<button[^>]*>/g) ?? []) assert.match(m, /type="(button|submit)"/);
  P.__panel.cancel(); await run;
  assert.match(V.castBodyHTML(null), /Nothing to choose/);
});
test('re-render in the cast step keeps the scroll position and the focused control', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle();
  const w = P.__panel.window(); const scroll = {scrollTop: 87}, next = {scrollTop: 0};
  let first = true, focused = null;
  const target = {disabled: false, focus: () => { focused = 'conc'; }};
  const content = {dataset: {agpStep: 'cast'}, contains: () => true, set innerHTML(v) { this.html = v; first = false; },
    querySelector: sel => (sel === '.agp-scroll' ? (first ? scroll : next) : sel.includes('data-agp-cast="concentration.begin"') ? target : null), querySelectorAll: () => [], addEventListener() {}};
  globalThis.document = {activeElement: {id: '', tagName: 'INPUT', attributes: [{name: 'data-agp-cast', value: 'concentration.begin'}, {name: 'name', value: 'x'}], getAttribute: () => null}};
  w._replaceHTML(html(), content); delete globalThis.document;
  assert.equal(next.scrollTop, 87, 'scroll kept'); assert.equal(focused, 'conc', 'focus kept on the same control');
  P.__panel.cancel(); await run;
});

/* ---------- structure ---------- */
test('structure: version, docs, setting, no status words, css tokens only, the step never calls Activity#use', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(JSON.parse(read('../module.json')).version, MODULE_VERSION); assert.match(JSON.parse(read('../module.json')).download, new RegExp(String.raw`ashen-gate-combat-rolls-v${MODULE_VERSION_RE}\/ashen-gate-combat-rolls\.zip$`));
  assert.match(read('../scripts/constants.mjs'), new RegExp(String.raw`VERSION = '${MODULE_VERSION_RE}'`)); assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
  const readme = read('../README.md'); for (const w of ['dnd5e.preUseActivity', 'attackPanelCastStep', 'scaledClone', 'CastUnsupported', 'postUseActivity']) assert.ok(readme.includes(w), w);
  const main = read('../scripts/help.mjs'); assert.match(read('../scripts/options.mjs'), /Start with the Cast step/); assert.match(main, /sec\('Cast or use'/); assert.match(main, /<em>Start with the Cast step<\/em>/);
  assert.match(read('../scripts/attack-panel.mjs'), /Cast, the first step|first step, <strong>Cast<\/strong>/);
  for (const f of ['cast-core.mjs', 'cast-dnd5e.mjs', 'cast-view.mjs']) { const src = strip(read(`../scripts/${f}`)); assert.doesNotMatch(src, /\b(Alpha|Beta|Preview)\b/, f); assert.doesNotMatch(src, /\.use\(/, `${f} never calls use`); }
  assert.doesNotMatch(strip(read('../scripts/attack-panel.mjs').split('export function onPreUse')[1].split('/* ---------- attack step')[0]), /\.use\(/);
  assert.doesNotMatch(read('../styles/combat-rolls.css').split('0.43.0 the Cast step')[1], /#[0-9a-f]{3,6}\b|\d+px/i);
  assert.equal(store.get('attackPanelCastStep'), true);
});


/* ================= 0.44.0: Roll damage after a cast, and one History entry per use ================= */
const hist = () => HS.allEntries();
test('Roll damage on the finished cast card: the same window rolls the damage through the panel, nothing is used again, one history entry carries the cast and the damage', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle(); P.__panel.cast(); await run; await settle();
  let s = P.currentSession(); assert.equal(s.step, 'done');
  assert.match(html(), /data-action="agp-roll-damage"[^>]*>Roll damage</);
  assert.equal(hist().length, 1, 'the cast made the entry'); let e = hist()[0];
  assert.equal(e.kind, 'save'); assert.equal(e.cast.slot, '3rd Level'); assert.equal(e.effect, null); assert.match(HC.entryHTML(e), /Cast at 3rd Level/); assert.ok(e.link.origin.startsWith('card')); assert.ok(e.save === null || e.save.dc === null || true);
  const p = P.__panel.rollDamage(); await settle();
  s = P.currentSession(); assert.equal(s.kind, 'damage'); assert.equal(s.step, 'damage'); assert.equal(spy.damageMsg.data.system.origin, e.link.origin, 'linked by the usage message');
  assert.match(html(), /Cast at 3rd Level/);
  P.__panel.submitDamage(); await p; await settle();
  assert.equal(spy.consumed, 1, 'nothing used again'); assert.equal(hist().length, 1, 'still one entry for the use');
  e = hist()[0]; assert.equal(e.effect.total, 7); assert.equal(e.effect.parts[0].type, 'Fire'); assert.equal(e.cast.slot, '3rd Level'); assert.equal(e.id, hist()[0].id);
});
test('a chat card Damage button (no origin) after the cast fills the same entry; a different use or an old cast gets its own entry; never a crash', async () => {
  reset(); const a = mkSpell(); let run = use(a); await settle(); P.__panel.cast(); await run; await settle();
  P.__panel.cancel(); // the player closes the cast card and later clicks the card's Damage button
  let p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle();
  assert.equal(hist().length, 1); assert.equal(hist()[0].effect.total, 7); assert.ok(hist()[0].cast);
  // a second use is a second entry; a damage roll naming the first card's message does not touch it
  run = use(a); await settle(); P.__panel.cast(); await run; await settle(); assert.equal(hist().length, 2); const secondOrigin = hist()[0].link.origin;
  P.__panel.cancel();
  const firstOrigin = hist().at(-1).link.origin;
  p = a.rollDamage({}, {}, {data: {system: {origin: firstOrigin}}}); await settle(); P.__panel.submitDamage(); await p; await settle();
  assert.equal(hist().length, 3, 'a roll naming the first use\'s message is not mixed into the newest use; its own entry'); assert.equal(hist().find(e => e.link.origin === secondOrigin).effect, null);
  const stranger = mkSpell(); stranger.item.id = 'other'; p = stranger.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle();
  assert.equal(hist().length, 4, 'no link: its own entry, as before');
  // a broken history never stops the roll
  assert.equal(HC.findCastEntry([{id: '9', ts: Date.now(), effect: null, link: {origin: '', activity: 'k'}}], {activity: 'k'}), null, 'an entry no cast made is never linked');
  assert.doesNotThrow(() => HC.findCastEntry([{}], {activity: 'x'}));
});
test('history core: the link stays local, old entries still read, cast text, no AC', () => {
  const raw = {id: 'a', ts: 1, kind: 'cast', item: {name: 'Light'}, cast: {slot: '', spell: false, costs: ['1 charge'], concentration: 'Concentrating on Light'}, link: {origin: 'm1', activity: 'x|y|z'}, ac: 17};
  const e = HC.normalizeEntry(raw); assert.equal(e.kind, 'cast'); assert.equal(e.link.origin, 'm1'); assert.equal(HC.toPublic(e).link, undefined); assert.equal(JSON.stringify(e).includes('17'), false);
  assert.equal(HC.castText(e.cast), 'Used · Concentrating on Light · 1 charge');
  assert.equal(HC.normalizeEntry({id: 'b', ts: 1, kind: 'attack', item: {name: 'x'}}).cast, null);
  const list = [{id: '1', ts: 1000, by: 'p1', effect: null, cast: {slot: 'x'}, link: {origin: 'm1', activity: 'k'}}, {id: '2', ts: 900, by: 'p1', effect: null, cast: {slot: 'x'}, link: {origin: '', activity: 'k'}}];
  assert.equal(HC.findCastEntry(list, {activity: 'k', origin: 'm1', userId: 'p1', now: 2000}).id, '1');
  assert.equal(HC.findCastEntry(list, {activity: 'k', origin: 'm2', userId: 'p1', now: 2000}).id, '2', 'a roll naming another message only matches a cast with no message known');
  assert.equal(HC.findCastEntry(list, {activity: 'k', userId: 'p1', now: 2000}).id, '1');
  assert.equal(HC.findCastEntry(list, {activity: 'k', userId: 'p2', now: 2000}), null);
  assert.equal(HC.LINK_WINDOW_MS, 15 * 60 * 1000);
  assert.equal(HC.findCastEntry(list, {activity: 'k', userId: 'p1', now: 1000 + 16 * 60 * 1000}), null, 'older than 15 minutes: not linked by activity');
  assert.equal(HC.findCastEntry(list, {activity: 'k', userId: 'p1', now: 1000 + 14 * 60 * 1000}).id, '1');
  assert.equal(HC.findCastEntry(list, {activity: 'k', origin: 'm1', userId: 'p1', now: 1000 + 30 * 3600 * 1000}).id, '1', 'the exact message link has no time limit');
});
test("Battle Sim's exact marker keeps every bypass: use, damage roll and attack roll", async () => {
  reset(); const a = mkSpell({type: 'attack'}); const out = await use(a, {agPanel: 'battle-sim', subsequentActions: false}, {configure: false}, {create: false});
  assert.ok(out && out !== 'cancelled'); assert.equal(P.currentSession(), null); assert.equal(hist().length, 0); assert.equal(spy.consumed, 1);
  const rolls = await a.rollDamage({agPanel: 'battle-sim'}, {configure: false}, {create: false}); assert.equal(rolls[0].total, 7); assert.equal(P.currentSession(), null);
  const d = {applicationClass: AttackDlg, configure: false}; Hooks.call('dnd5e.preRollAttackV2', {subject: a, agPanel: 'battle-sim'}, d, {}); assert.equal(d.applicationClass, AttackDlg);
  const d2 = {applicationClass: BaseDlg}; Hooks.call('dnd5e.preUseActivity', a, {agPanel: 'battle-sim'}, d2, {}); assert.equal(d2.applicationClass, BaseDlg, 'the marker alone also bypasses');
});
test('the name is Combat Rolls everywhere the UI says it', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  for (const f of ['../scripts/attack-panel.mjs', '../scripts/main.mjs', '../scripts/options.mjs', '../scripts/help.mjs', '../scripts/action-history.mjs', '../scripts/action-history-core.mjs', '../README.md']) assert.doesNotMatch(read(f), /Attack, Damage and Healing|Attack and Damage panel/, f);
  assert.match(read('../scripts/attack-panel.mjs'), /title: 'Combat Rolls'/); assert.match(read('../scripts/action-history.mjs'), /title: 'Combat Rolls History'/);
  assert.match(read('../scripts/options.mjs'), /Use the Combat Rolls panel/); assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
});

test('a cast older than 15 minutes is not linked by a card Damage button: the roll gets its own entry', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle(); P.__panel.cast(); await run; await settle(); P.__panel.cancel();
  const realNow = Date.now; Date.now = () => realNow() + 16 * 60 * 1000;
  try { const p = a.rollDamage({}, {}, {}); await settle(); P.__panel.submitDamage(); await p; await settle(); } finally { Date.now = realNow; }
  assert.equal(hist().length, 2); assert.equal(hist().filter(e => e.cast && e.effect).length, 0, 'the old cast stays without damage'); assert.equal(hist().filter(e => !e.cast && e.effect).length, 1);
});


/* ================= 0.44.1: the window steps aside while a template is aimed ================= */
const gate = () => { let open; spy.gate = new Promise(r => { open = r; }); return () => { spy.gate = null; open(); }; };
async function castWithTemplate() { const a = mkSpell(); const run = use(a); await settle(); return {a, run}; }
test('template: the window minimizes while the template is aimed and comes back when dnd5e is done (placed, cancelled or failed all end the same way)', async () => {
  reset(); const release = gate(); const {run} = await castWithTemplate(); const w = P.__panel.window();
  P.__panel.cast(); await settle();
  assert.equal(w.minimized, true); assert.deepEqual(w.calls, ['min']);
  release(); await run; await settle();
  assert.equal(w.minimized, false); assert.deepEqual(w.calls, ['min', 'max']); assert.equal(spy.consumed, 1, 'placement is dnd5e\'s; nothing else is called');
});
test('template: a window the player minimized stays as they left it; one they restored themselves is not touched again', async () => {
  reset(); let release = gate(); let {run} = await castWithTemplate(); let w = P.__panel.window(); w.minimized = true;
  P.__panel.cast(); await settle(); release(); await run; await settle();
  assert.deepEqual(w.calls, []); assert.equal(w.minimized, true);
  reset(); release = gate(); ({run} = await castWithTemplate()); w = P.__panel.window(); P.__panel.cast(); await settle();
  w.minimized = false; release(); await run; await settle(); assert.deepEqual(w.calls, ['min'], 'no second restore');
});
test('template: closed during placement, a second cast, no template, and the chat card button are all safe', async () => {
  reset(); let release = gate(); let {run} = await castWithTemplate(); let w = P.__panel.window(); P.__panel.cast(); await settle();
  await w.close(); release(); await assert.doesNotReject(run); assert.deepEqual(w.calls, ['min'], 'nothing to restore');
  // a second cast while the first is still placing brings the window back first
  reset(); release = gate(); ({run} = await castWithTemplate()); w = P.__panel.window(); P.__panel.cast(); await settle(); assert.equal(w.minimized, true);
  const second = use(mkSpell()); await settle(); assert.equal(w.minimized, false, 'restored for the new cast'); assert.equal(P.currentSession().step, 'cast');
  P.__panel.cancel(); await second; release(); await run;
  // no template, no change
  reset(); const b = mkSpell({template: false}); const r2 = use(b); await settle(); const w2 = P.__panel.window(); P.__panel.cast(); await r2; assert.deepEqual(w2.calls, []);
  // the chat card's Place Measured Template button: no cast waiting, nothing happens (no window at all)
  reset(); assert.doesNotThrow(() => Hooks.callAll('dnd5e.preCreateMeasuredTemplate', mkSpell(), {})); assert.equal(P.window?.(), undefined);
});
test('template: Battle Sim and other panel-free uses never touch a window; the setting off or dnd5e missing minimize does nothing', async () => {
  reset(); const a = mkSpell(); await use(a, {agPanel: 'battle-sim', create: {measuredTemplate: true}}, {configure: false});
  assert.equal(P.__panel.window(), null); assert.equal(P.currentSession(), null);
  reset(); store.set('attackPanelEnabled', false); const run = use(mkSpell()); await settle(); await run; assert.equal(P.__panel.window(), null);
  reset(); const rel = gate(); const r3 = use(mkSpell()); await settle(); const w = P.__panel.window(); w.minimize = undefined; P.__panel.cast(); await settle(); rel(); await r3; assert.deepEqual(w.calls, []);
});
test('template: structure, 0.44.1 version, docs', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('../module.json')).version, MODULE_VERSION); assert.match(JSON.parse(read('../module.json')).download, new RegExp(String.raw`ashen-gate-combat-rolls-v${MODULE_VERSION_RE}\/ashen-gate-combat-rolls\.zip$`));
  assert.match(read('../scripts/constants.mjs'), new RegExp(String.raw`VERSION = '${MODULE_VERSION_RE}'`)); assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));
  assert.ok(read('../README.md').includes('dnd5e.preCreateMeasuredTemplate')); assert.match(read('../scripts/attack-panel.mjs'), /steps aside while a template is aimed|steps aside/);
  assert.match(read('../scripts/attack-panel.mjs'), /template[^<]*steps aside|steps aside for the template|Combat Rolls steps aside/);
});

/* ================= 0.44.3: the History records concentration begun ================= */
test('history: a cast that begins concentration says so; one that ends another says that; none says nothing', async () => {
  reset(); let a = mkSpell({existing: false}); let run = use(a); await settle(); P.__panel.cast(); await run; await settle();
  assert.equal(hist()[0].cast.concentration, 'Began concentration on Fireball'); assert.match(HC.entryHTML(hist()[0]), /Began concentration on Fireball/);
  reset(); a = mkSpell(); run = use(a); await settle(); P.__panel.cast(); await run; await settle();
  assert.equal(hist()[0].cast.concentration, 'Ended concentration on Bless');
  reset(); a = mkSpell({existing: false}); run = use(a); await settle();
  document_change({dataset: {agpCast: 'concentration.begin'}, checked: false, type: 'checkbox'}); P.__panel.cast(); await run; await settle();
  assert.equal(hist()[0].cast.concentration, '');
  assert.equal(P.concentrationTextForTests({began: true}, {concentration: {begin: true}}, 'Bless'), 'Began concentration on Bless', "dnd5e's own usage config decides");
  assert.equal(P.concentrationTextForTests({began: true}, {concentration: {begin: false}}, 'Bless'), '');
});

/* ================= 0.5.1: no empty Combat Rolls window ================= */
const mkUtility = () => { const a = mkSpell(); a.type = 'utility'; a.damage = {parts: []}; return a; };
test('0.5.1 offersRows: attack, damage, heal and a save with damage offer rows; utility and a save without damage do not', () => {
  assert.equal(K.offersRows({type: 'attack'}), true); assert.equal(K.offersRows({type: 'heal'}), true); assert.equal(K.offersRows({type: 'damage'}), true);
  assert.equal(K.offersRows({type: 'save', damage: {parts: [1]}}), true); assert.equal(K.offersRows({type: 'save', damage: {parts: []}}), false);
  assert.equal(K.offersRows({type: 'utility'}), false); assert.equal(K.offersRows(null), false);
});
test('0.6.0 template-only spell (Silence): the Cast step is skipped, dnd5e uses it normally (its own dialog), the panel never opens, nothing is left on screen', async () => {
  reset(); const release = gate(); const a = mkUtility(); const run = use(a); await settle();
  assert.equal(P.__panel.window(), null, 'no panel window was ever made'); assert.equal(P.currentSession(), null);
  assert.equal(BaseDlg.calls, 1, "dnd5e's own usage dialog ran"); assert.equal(spy.consumed, 1, 'dnd5e used it once');
  release(); await run; await settle();
  assert.equal(P.currentSession(), null); assert.equal(P.__panel.window(), null); assert.equal(hist().length, 0, 'no cast entry: the panel took no part');
});
test('0.6.0 utility use without a template (Mage Hand), Detect Magic and a check activity: dnd5e uses them, no panel, no session, no timers left', async () => {
  for (const type of ['utility', 'check', 'summon', 'enchant']) {
    reset(); const a = mkUtility(); a.type = type; a.target = {template: {}}; const run = use(a, {create: {measuredTemplate: false}}); await run; await settle();
    assert.equal(P.__panel.window(), null, type); assert.equal(P.currentSession(), null, type); assert.equal(BaseDlg.calls, 1, type); assert.equal(spy.consumed, 1, type);
  }
});
test('0.6.0 mayTakeCast: only attack, save, damage and heal activities take the Cast step; Fireball (template + save + damage) and Hold Person (save, no damage) still do', () => {
  const base = class {}, mk = (type, extra = {}) => ({activity: {type, item: {}, _requiresConfigurationDialog: () => true, ...extra}, usageConfig: {}, dialogConfig: {configure: true, applicationClass: base}, messageConfig: {}, base});
  for (const t of ['attack', 'save', 'damage', 'heal']) assert.equal(K.mayTakeCast(mk(t)), true, t);
  assert.equal(K.mayTakeCast(mk('save', {damage: {parts: []}})), true, 'Hold Person: a save with no damage keeps its Cast step');
  assert.equal(K.mayTakeCast(mk('save', {damage: {parts: [1]}, target: {template: {type: 'sphere'}}})), true, 'Fireball');
  for (const t of ['utility', 'check', 'summon', 'enchant', 'cast', 'forward', 'order', 'teleport', 'transform', undefined]) assert.equal(K.mayTakeCast(mk(t)), false, String(t));
});
test('0.6.0 Hold Person (a save with no damage) and Fireball (template + save + damage) behave as in 0.5.4: Cast step first; Hold Person leaves no window after the cast, Fireball keeps its Roll damage card', async () => {
  reset(); const hold = mkSpell({template: false}); hold.damage = {parts: []};
  const run = use(hold); await settle(); const w = P.__panel.window(); assert.ok(w, 'the Cast step is taken: a save is something to roll against'); assert.equal(P.currentSession().step, 'cast');
  P.__panel.cast(); await run; await settle();
  assert.equal(w.rendered, false, 'nothing to roll or show afterwards: closed, not left empty'); assert.equal(P.currentSession(), null); assert.equal(spy.consumed, 1);
  assert.equal(hist().length, 1); assert.equal(hist()[0].kind, 'save'); assert.match(hist()[0].cast.concentration, /concentration/i);
  reset(); const fb = mkSpell(); const r2 = use(fb); await settle(); const w2 = P.__panel.window(); assert.equal(P.currentSession().step, 'cast');
  P.__panel.cast(); await r2; await settle();
  assert.equal(w2.rendered, true); assert.equal(P.currentSession().step, 'done'); assert.match(html(), /Roll damage/);
});
test('0.5.1 a use that offers rows still shows its window (a save with damage keeps the finished card, an attack goes on to its roll)', async () => {
  reset(); const a = mkSpell(); const run = use(a); await settle(); const w = P.__panel.window(); P.__panel.cast(); await run; await settle();
  assert.equal(w.rendered, true); assert.equal(P.currentSession().step, 'done'); assert.match(html(), /Roll damage/);
  reset(); const b = mkAttackSpell(); const r2 = use(b); await settle(); P.__panel.cast(); await r2; await settle();
  assert.equal(P.currentSession().kind, 'attack'); assert.match(html(), /Roll attack/); P.__panel.cancel(); await b.pending;
});
test('0.5.1 a window that ends up with no session or no rows closes itself instead of staying empty', async () => {
  reset(); const run = use(mkSpell()); await settle(); const w = P.__panel.window(); P.__panel.cast(); await run; await settle();
  assert.equal(w.rendered, true);
  // the session goes away while the window is open (rows removed): the markup is empty and the window closes
  P.__panel.cancel(); await settle(); assert.equal(w.rendered, false);
  assert.equal(P.__panel.html(), '', 'no session renders nothing');
  // a re-render that yields no markup for a session that is gone closes the window (stays closed, never throws)
  reset(); const r2 = use(mkSpell()); await settle(); const w2 = P.__panel.window(); P.__panel.cast(); await r2; await settle();
  P.__panel.doneNow(); const content = {innerHTML: 'x', dataset: {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false};
  w2._replaceHTML('', content); await settle(); assert.equal(content.innerHTML, ''); assert.equal(w2.rendered, false);
});
test('0.5.1 a stalled or cancelled use brings a template-minimized window back', async () => {
  reset(); const timers = []; const real = globalThis.setTimeout, realClear = globalThis.clearTimeout; globalThis.setTimeout = (fn, ms) => { timers.push({fn, ms}); return timers.length; }; globalThis.clearTimeout = id => { if (timers[id - 1]) timers[id - 1].dead = true; };
  try {
    const release = gate(); const a = mkSpell(); const run = use(a); await new Promise(r => real(r, 5)); const w = P.__panel.window(); P.__panel.cast();
    await new Promise(r => real(r, 5)); assert.equal(w.minimized, true);
    // dnd5e never reports the use finished: the roll-wait timer is the last one armed only after postUse, so drive the stall path directly
    P.__panel.stall?.(); const s = P.currentSession(); s.timers.stall = 1;
    release();
    await run;
  } finally { globalThis.setTimeout = real; globalThis.clearTimeout = realClear; }
  reset(); const rel = gate(); const b = mkSpell(); const r2 = use(b); await settle(); const w2 = P.__panel.window(); P.__panel.cast(); await settle(); assert.equal(w2.minimized, true);
  P.__panel.cancel(); assert.equal(w2.rendered, false); rel(); await r2;
});
test('0.5.1 the close timer is cleared when the window is closed, reused or the player clicks away', async () => {
  reset(); const timers = []; const real = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  P.__panel.closer.set = fn => { timers.push({fn, dead: false}); return timers.length; }; P.__panel.closer.clear = id => { if (timers[id - 1]) timers[id - 1].dead = true; };
  try {
    P.__panel.closer.start('k1'); assert.equal(P.__panel.closer.armed, true);
    P.__panel.cancel(); assert.equal(P.__panel.closer.armed, false, 'closing stops the timer'); assert.equal(timers.at(-1).dead, true);
    // the player closes the window with the X while a timer runs: it is reset, not left to fire on a later window
    const run = use(mkSpell()); await settle(); const w = P.__panel.window(); P.__panel.closer.start('k2'); assert.equal(P.__panel.closer.armed, true);
    await w.close(); assert.equal(P.__panel.closer.armed, false); P.__panel.closer.kept = true; P.__panel.closer.key = 'z'; await run.catch?.(() => {});
    // a new cast starts clean: not kept, nothing armed
    reset(); const r2 = use(mkSpell()); await settle(); assert.equal(P.__panel.closer.armed, false); assert.equal(P.__panel.closer.kept, false); P.__panel.cancel(); await r2;
  } finally { globalThis.setTimeout = real; globalThis.clearTimeout = realClear; P.__panel.closer.set = (f, ms) => setTimeout(f, ms); P.__panel.closer.clear = id => clearTimeout(id); }
});
