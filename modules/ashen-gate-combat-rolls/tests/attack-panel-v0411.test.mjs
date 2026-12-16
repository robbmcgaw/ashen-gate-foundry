// 0.41.1 Combat Rolls panel: the roll mode computed from the target, the attacker's conditions and the situation, ending Guiding Bolt, the
// attack recap on the damage step. Mocked Foundry and a mocked dnd5e pipeline: proves our logic and wiring, NOT dnd5e's real behaviour, the canvas,
// token reads, the real socket between two clients, or the live window. Pure rules are tested with plain objects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as C from '../scripts/attack-panel-core.mjs';
import * as X from '../scripts/panel-extras-core.mjs';
import * as G from '../scripts/roll-grants-core.mjs';
import * as T from '../scripts/roll-grants-table.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const ID = 'ashen-gate-combat-rolls';
const eff = (name, extra = {}) => ({id: `e-${name}`, name, changes: [], ...extra});
const actorWith = (o = {}) => ({id: 'a1', uuid: 'Actor.a1', statuses: new Set(), appliedEffects: [], items: [], flags: {}, system: {attributes: {}}, ...o});
const tg = (name, {statuses = [], effects = []} = {}) => ({key: `Token.${name}`, name, actor: `Actor.${name}`, statuses: new Set(statuses), effects});
const mode = (o = {}) => G.computeAttackMode({auto: true, actionType: 'mwak', ...o});
const labels = r => ({adv: r.advantage.map(s => s.id), dis: r.disadvantage.map(s => s.id), mode: r.mode});

/* ================= the rule and the tables ================= */
test('rule: advantage only, disadvantage only, both cancel whatever the counts, several of one side stay one side', () => {
  assert.equal(G.modeFrom(true, false), 1); assert.equal(G.modeFrom(false, true), -1); assert.equal(G.modeFrom(true, true), 0); assert.equal(G.modeFrom(false, false), 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Guiding Bolt')]})]}).mode, 1);
  assert.equal(mode({attacker: {statuses: ['poisoned']}}).mode, -1);
  const both = mode({attacker: {statuses: ['poisoned']}, targets: [tg('Orc', {effects: [eff('Guiding Bolt')]})]});
  assert.equal(both.mode, 0); assert.deepEqual(labels(both).adv, ['guidingBolt']); assert.deepEqual(labels(both).dis, ['self.poisoned']);
  const manyAdv = mode({targets: [tg('Orc', {statuses: ['blinded', 'paralyzed', 'stunned'], effects: [eff('Guiding Bolt')]})], attacker: {statuses: ['invisible']}});
  assert.equal(manyAdv.mode, 1); assert.equal(manyAdv.advantage.length, 5);
  const oneVsMany = mode({targets: [tg('Orc', {statuses: ['blinded', 'paralyzed']})], attacker: {statuses: ['poisoned']}});
  assert.equal(oneVsMany.mode, 0, 'two advantages and one disadvantage still cancel');
});
test('dnd5e\'s own advantage is read from the roll config and combined, never recomputed', () => {
  const adv = {ADVANTAGE: 1, DISADVANTAGE: -1};
  assert.deepEqual(G.dndFlags([{options: {advantage: true}}]), {advantage: true, disadvantage: false});
  assert.deepEqual(G.dndFlags([{options: {advantageMode: -1}}]), {advantage: false, disadvantage: true});
  assert.deepEqual(G.dndFlags([{options: {advantage: true, disadvantage: true}}]), {advantage: true, disadvantage: true});
  assert.deepEqual(G.dndFlags(undefined), {advantage: false, disadvantage: false});
  const r = mode({dnd: {advantage: true}, attacker: {statuses: ['poisoned']}});
  assert.equal(r.mode, 0, 'dnd5e advantage plus our disadvantage cancel'); assert.equal(r.advantage[0].who, 'dnd5e');
  assert.equal(mode({dnd: {advantage: true}, targets: [tg('Orc', {effects: [eff('Guiding Bolt')]})]}).mode, 1, 'same side adds nothing but is not an error');
  assert.equal(mode({dnd: {disadvantage: true}}).mode, -1);
  assert.equal(adv.ADVANTAGE, 1);
});
test('option off: only dnd5e\'s choice, no consume list', () => {
  const r = mode({auto: false, dnd: {advantage: true}, attacker: {statuses: ['poisoned']}, targets: [tg('Orc', {effects: [eff('Guiding Bolt')]})]});
  assert.equal(r.mode, 1); assert.equal(r.advantage.length, 1); assert.equal(r.disadvantage.length, 0); assert.deepEqual(r.consume, []);
});
test('unknown and disabled effects are ignored; names match case-insensitively and with a suffix', () => {
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Blessing of Something')]})]}).mode, 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Guiding Bolt', {disabled: true})]})]}).mode, 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Guiding Bolt', {isSuppressed: true})]})]}).mode, 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('GUIDING BOLT (marked)')]})]}).mode, 1);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Not Guiding Bolt')]})]}).mode, 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Something', {flags: {dnd5e: {identifier: 'guiding-bolt'}}})]})]}).mode, 1, 'identifier');
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Outlined')]})]}).mode, 1, '2024 Faerie Fire effect name');
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Faerie Fire')]})]}).mode, 1, '2014 name');
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Marker', {statuses: ['marked']})]})]}).mode, 0, 'the marked status alone is not Guiding Bolt');
  assert.equal(mode({targets: [tg('Orc', {statuses: ['charmed', 'deafened']})]}).mode, 0);
});
test('target conditions matrix: melee and ranged, with and without a known distance', () => {
  const run = (statuses, actionType, feet) => mode({actionType, targets: [tg('Orc', {statuses})], facts: feet === undefined ? {} : {distances: [{key: 'Token.Orc', name: 'Orc', feet}]}}).mode;
  for (const s of ['blinded', 'paralyzed', 'stunned', 'unconscious', 'restrained']) { assert.equal(run([s], 'mwak'), 1, s); assert.equal(run([s], 'rwak'), 1, s); }
  assert.equal(run(['invisible'], 'mwak'), -1); assert.equal(run(['invisible'], 'rsak'), -1);
  assert.equal(run(['prone'], 'mwak'), 1, 'melee, distance unknown');
  assert.equal(run(['prone'], 'rwak'), -1, 'ranged, distance unknown');
  assert.equal(run(['prone'], 'rwak', 5), 1, 'adjacent beats the attack type');
  assert.equal(run(['prone'], 'mwak', 10), -1, 'a reach attack from 10 feet is not within 5 feet');
  assert.equal(run(['prone'], undefined), 0, 'attack type unknown: nothing is guessed');
  assert.equal(run(['unconscious', 'prone'], 'rwak'), 0, 'Unconscious and Prone at range cancel (2024)');
  assert.equal(run(['unconscious', 'prone'], 'mwak'), 1);
  assert.equal(run(['invisible', 'blinded'], 'mwak'), 0);
  assert.equal(mode({targets: [tg('Orc', {effects: [eff('Blinded')]})]}).mode, 1, 'a plain effect with the condition name counts');
});
test('attacker conditions: Poisoned Blinded Restrained Prone disadvantage, Invisible advantage; Frightened and Exhaustion are not applied', () => {
  for (const s of ['poisoned', 'blinded', 'restrained', 'prone']) assert.equal(mode({attacker: {statuses: [s]}}).mode, -1, s);
  assert.equal(mode({attacker: {statuses: ['invisible']}}).mode, 1);
  assert.equal(mode({attacker: {statuses: ['frightened', 'exhaustion', 'hiding']}}).mode, 0);
  assert.equal(mode({attacker: {effects: [eff('Poisoned')]}}).mode, -1);
  assert.equal(mode({attacker: {statuses: ['poisoned', 'invisible']}}).mode, 0);
});
test('situations: long range per target, hostile creature next to a ranged attacker; melee unaffected; unknown facts do nothing', () => {
  const range = {value: 80, long: 320};
  const far = distances => ({actionType: 'rwak', range, targets: [tg('Orc')], facts: {distances}});
  assert.equal(mode(far([{key: 'Token.Orc', name: 'Orc', feet: 100}])).mode, -1);
  assert.equal(mode(far([{key: 'Token.Orc', name: 'Orc', feet: 60}])).mode, 0, 'inside normal range');
  assert.equal(mode(far([{key: 'Token.Orc', name: 'Orc', feet: 400}])).mode, 0, 'beyond long range is not attackable; nothing is added');
  assert.equal(mode(far([])).mode, 0, 'distance unknown');
  assert.equal(mode({...far([{key: 'Token.Orc', name: 'Orc', feet: 100}]), actionType: 'mwak'}).mode, 0);
  assert.equal(mode({actionType: 'rwak', facts: {hostileAdjacent: true}}).mode, -1);
  assert.equal(mode({actionType: 'rwak', facts: {hostileAdjacent: null}}).mode, 0);
  assert.equal(mode({actionType: 'mwak', facts: {hostileAdjacent: true}}).mode, 0);
  const cancel = mode({actionType: 'rwak', facts: {hostileAdjacent: true}, targets: [tg('Orc', {statuses: ['paralyzed']})]});
  assert.equal(cancel.mode, 0);
});
test('several targets: only what every target has is applied, the rest is a note', () => {
  const two = [tg('Orc', {effects: [eff('Guiding Bolt')]}), tg('Imp')];
  const r = mode({targets: two});
  assert.equal(r.mode, 0); assert.equal(r.notes.length, 1); assert.match(r.notes[0], /Guiding Bolt \(Advantage\) applies to Orc only/); assert.match(r.notes[0], /one attack roll for every target/);
  assert.deepEqual(r.consume, [], 'not applied, so not consumed');
  const all = mode({targets: [tg('Orc', {statuses: ['blinded']}), tg('Imp', {statuses: ['blinded']})]});
  assert.equal(all.mode, 1); assert.match(all.advantage[0].label, /Blinded on every target/);
  const lines = G.whyLines(r); assert.ok(lines.some(l => /not used/.test(l)));
});
test('Why lines and effect rows: text for each side and the result; target rows read "Target: Guiding Bolt"', () => {
  const r = mode({attacker: {statuses: ['poisoned']}, targets: [tg('Goblin', {effects: [eff('Guiding Bolt')]})]});
  const lines = G.whyLines(r);
  assert.deepEqual(lines, ['Advantage: Guiding Bolt on Goblin.', 'Disadvantage: you are Poisoned.', 'Result: Normal. Advantage and disadvantage cancel out, whatever their number.']);
  const rows = G.grantRows(r);
  assert.deepEqual(rows.map(x => [x.name, x.what, x.source]), [['Target: Guiding Bolt', 'Advantage', 'target'], ['You: Poisoned', 'Disadvantage', 'condition']]);
  assert.deepEqual(G.whyLines(mode({})), []);
  assert.deepEqual(G.whyLines(mode({targets: [tg('A', {effects: [eff('Guiding Bolt')]})]})), ['Advantage: Guiding Bolt on A.', 'Result: Advantage.']);
  assert.ok(C.EFFECT_SOURCE_LABEL.target && C.EFFECT_SOURCE_LABEL.situation);
});
test('the generic flag declares a source in data; invalid flags are ignored', () => {
  const flag = v => eff('Hunter\'s Quarry', {flags: {[ID]: {grantsAttack: v}}});
  assert.equal(mode({targets: [tg('Orc', {effects: [flag({mode: 'advantage'})]})]}).mode, 1, 'scope defaults to all');
  assert.equal(mode({targets: [tg('Orc', {effects: [flag({mode: 'disadvantage', scope: 'ranged', consume: false})]})]}).mode, 0, 'melee attack, ranged scope');
  assert.equal(mode({actionType: 'rwak', targets: [tg('Orc', {effects: [flag({mode: 'disadvantage', scope: 'ranged'})]})]}).mode, -1);
  assert.equal(mode({actionType: undefined, targets: [tg('Orc', {effects: [flag({mode: 'advantage', scope: 'melee'})]})]}).mode, 0, 'scope needs a known attack type');
  const c = mode({targets: [tg('Orc', {effects: [flag({mode: 'advantage', consume: true})]})]});
  assert.equal(G.consumeRequests(c).length, 0, 'no uuid on a bare effect, so nothing to ask for');
  for (const bad of [{mode: 'sideways'}, {mode: 'advantage', scope: 'everywhere'}, {mode: 'advantage', consume: 'yes'}, 'advantage', null, {}]) assert.equal(G.readGrantFlag(flag(bad)), null, JSON.stringify(bad));
  assert.deepEqual(G.readGrantFlag(flag({mode: 'advantage', consume: true})), {mode: 'advantage', scope: 'all', consume: true});
  assert.equal(T.GRANT_FLAG, 'grantsAttack');
});
test('tables are frozen data with unique ids', () => {
  const ids = [...T.TARGET_EFFECT_GRANTS, ...T.TARGET_CONDITION_GRANTS, ...T.ATTACKER_CONDITION_GRANTS, ...T.SITUATION_GRANTS].map(r => r.id);
  assert.equal(new Set(ids).size, ids.length); assert.ok(Object.isFrozen(T.TARGET_EFFECT_GRANTS));
  assert.equal(T.TARGET_EFFECT_GRANTS.find(r => r.id === 'guidingBolt').consume, true); assert.equal(T.TARGET_EFFECT_GRANTS.find(r => r.id === 'faerieFire').consume, false);
  assert.ok(T.APPLIED_STATUSES.target.includes('prone') && !T.APPLIED_STATUSES.attacker.includes('frightened'));
});
test('consumption requests: one per effect, only Guiding Bolt style effects, skipped when already asked', () => {
  const gb = {...eff('Guiding Bolt'), uuid: 'Actor.Orc.ActiveEffect.gb', parent: {uuid: 'Actor.Orc'}};
  const ff = {...eff('Faerie Fire'), uuid: 'Actor.Orc.ActiveEffect.ff'};
  const r = mode({targets: [tg('Orc', {effects: [gb, ff]})]});
  assert.deepEqual(G.consumeRequests(r).map(c => [c.effectUuid, c.effectName, c.targetName]), [['Actor.Orc.ActiveEffect.gb', 'Guiding Bolt', 'Orc']]);
  assert.deepEqual(G.consumeRequests(r, new Set(['Actor.Orc.ActiveEffect.gb'])), []);
  assert.deepEqual(G.consumeRequests(null), []);
});
test('GM side check: requester must be the author of an attack message against that creature, and the effect must be a consumed grant', async () => {
  const holder = {uuid: 'Actor.Orc', name: 'Orc', token: null, parent: null};
  const gb = {documentName: 'ActiveEffect', name: 'Guiding Bolt', parent: holder, disabled: false};
  const msg = {type: 'attack', author: {id: 'u1'}, rolls: [{}], system: {targets: [{actor: 'Actor.Orc'}]}};
  const deps = {getMessage: id => (id === 'm1' ? msg : null), resolveEffect: async uuid => (uuid === 'E1' ? gb : uuid === 'E2' ? {...gb, name: 'Faerie Fire'} : null)};
  assert.equal(await G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u1'}, deps), gb);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u2'}, deps), /Only the player who rolled/);
  await assert.rejects(G.verifyConsume({messageId: 'nope', effectUuid: 'E1'}, {id: 'u1'}, deps), /not found/);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'zzz'}, {id: 'u1'}, deps), /effect was not found/);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E2'}, {id: 'u1'}, deps), /not one an attack ends/);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u1'}, {...deps, getMessage: () => ({...msg, system: {targets: [{actor: 'Actor.Imp'}]}})}), /not made against/);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u1'}, {...deps, getMessage: () => ({...msg, rolls: []})}), /no attack roll/);
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u1'}, {...deps, getMessage: () => ({...msg, type: 'save'})}), /Only an attack roll/, '0.10.2: a save or other roll message cannot end a grant');
  await assert.rejects(G.verifyConsume({messageId: 'm1', effectUuid: 'E1'}, {id: 'u1'}, {...deps, resolveEffect: async () => ({...gb, disabled: true})}), /not one an attack ends/, 'a disabled effect is not a grant');
});
test('reminders: with automatic detection on, what is applied is not repeated; with it off they stay', () => {
  const ctx = (auto, extra = {}) => ({auto, activity: {getActionType: () => 'rwak'}, config: {}, actor: actorWith({statuses: new Set(['invisible'])}), item: {system: {range: {value: 80, long: 320}}},
    targets: [{name: 'Orc', statuses: new Set(['prone', 'invisible'])}], facts: () => ({distances: [{name: 'Orc', feet: 100}], hostileAdjacent: true, attackerStatuses: new Set(['invisible'])}), ...extra});
  const off = X.reminderLines(ctx(false)).join('|'), on = X.reminderLines(ctx(true)).join('|');
  assert.match(off, /long range/); assert.match(off, /Prone/); assert.match(off, /within 5 feet of you/); assert.match(off, /you are Invisible/);
  assert.equal(on, '');
  assert.match(X.reminderLines(ctx(true, {actor: actorWith({statuses: new Set(['hiding'])}), facts: () => ({attackerStatuses: new Set(['hiding'])}), targets: []})).join('|'), /Hiding/, 'Hiding is still only a reminder');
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

/* ================= wiring: the panel pre-selects, shows why, ends Guiding Bolt ================= */
const registry = new Map();
globalThis.fromUuidSync = uuid => registry.get(uuid) ?? null;
const deletions = [];
function effectOn(name, holder, {isOwner = false, extra = {}} = {}) {
  const e = {id: `fx-${name}`, uuid: `${holder}.ActiveEffect.${name.replace(/\W/g, '')}`, name, changes: [], disabled: false, statuses: new Set(), parent: {isOwner}, delete: async function () { deletions.push(this.uuid); }, ...extra};
  registry.set(e.uuid, e); return e;
}
function targetToken(name, {statuses = [], effects = []} = {}) {
  const actor = {uuid: `Actor.${name}`, statuses: new Set(statuses), appliedEffects: effects, system: {attributes: {ac: {value: 12}}}};
  const token = {document: {name, uuid: `Token.${name}`, actor}, actor};
  registry.set(`Token.${name}`, {name, actor, parent: null});
  return token;
}
const msgTarget = name => ({name, ac: 12, token: `Token.${name}`, actor: `Actor.${name}`});
const asPlayer = (gmOnline = true) => { game.user.isGM = false; game.users = gmOnline ? [{isGM: true, active: true}] : []; };
const asGM = () => { game.user.isGM = true; game.users = [{isGM: true, active: true}]; };
const fresh = () => { reset(); deletions.length = 0; registry.clear(); game.user.isGM = false; game.users = []; P.installAttackPanel(); };

test('settings: the new option defaults on, is client-side, and the hook for target changes is registered once', () => {
  fresh();
  assert.equal(P.autoDetect(), true); assert.equal(store.get('attackPanelAutoMode'), true);
  assert.equal(hooks.get('targetToken').length, 1);
  store.set('attackPanelAutoMode', false); assert.equal(P.autoDetect(), false);
  assert.match(readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8'), /SETTING\.AUTO_MODE, \{[^}]*scope: 'client'/);
});
test('Guiding Bolt on the target (GM client): Advantage pre-selected, reasons shown, effect removed once, not again on a repeat', async () => {
  fresh(); asGM();
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  const s = P.currentSession();
  assert.equal(s.form.mode, 1);
  const html = P.__panel.html();
  assert.match(html, /Advantage: Guiding Bolt on Orc\./); assert.match(html, /Result: Advantage\./); assert.match(html, /Target: Guiding Bolt/); assert.match(html, /data-agp-why role="status" aria-live="polite"/);
  assert.match(html, /<button type="button" role="radio" aria-checked="true" data-agp-mode="1">/);
  P.__panel.submitAttack(); const rolls = await ctl.promise; await settle();
  assert.equal(rolls[0].options.advantageMode, 1, 'the roll is made with Advantage');
  assert.deepEqual(deletions, [gb.uuid]);
  assert.match(P.__panel.html(), /Guiding Bolt on Orc has ended\./);
  P.__panel.endGrants(); P.__panel.endGrants(); await settle();
  assert.equal(deletions.length, 1, 'a reroll or a repeat never ends it twice');
});
test('Guiding Bolt, player client with a GM online: one request to the GM client with the message and effect; no direct write', async () => {
  fresh(); asPlayer(true);
  const asked = []; P.setGrantBridge(async d => { asked.push(d); });
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  assert.deepEqual(asked, [{messageId: 'm1', effectUuid: gb.uuid}]); assert.deepEqual(deletions, []);
  P.__panel.endGrants(); await settle(); assert.equal(asked.length, 1);
  assert.match(P.__panel.html(), /Guiding Bolt on Orc has ended\./);
});
test('Guiding Bolt, no GM connected or the request fails: the roll still happens and the panel says what to do', async () => {
  fresh(); asPlayer(false); P.setGrantBridge(async () => { throw new Error('nope'); });
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  let ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  P.__panel.submitAttack(); let rolls = await ctl.promise; await settle();
  assert.equal(rolls.length, 1, 'the roll is not blocked'); assert.match(P.__panel.html(), /Remove the Guiding Bolt on Orc yourself \(no GM connected\)\./); assert.deepEqual(deletions, []);
  fresh(); asPlayer(true); P.setGrantBridge(async () => { throw new Error('The GM client did not answer.'); });
  game.user.targets = new Set([targetToken('Orc', {effects: [effectOn('Guiding Bolt', 'Actor.Orc')]})]);
  ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  P.__panel.submitAttack(); rolls = await ctl.promise; await settle();
  assert.equal(rolls.length, 1); assert.match(P.__panel.html(), /was not ended \(The GM client did not answer\.\)\. Ask your GM to remove it\./);
});
test('a miss still ends Guiding Bolt (the next attack roll against it, hit or miss)', async () => {
  fresh(); asGM(); rolledDice = [3];
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [{...msgTarget('Orc'), ac: 30}];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  assert.match(P.__panel.html(), /MISS/); assert.deepEqual(deletions, [gb.uuid]);
});
test('Faerie Fire gives Advantage and is not consumed; Guiding Bolt cancelled by your Poisoned is still consumed', async () => {
  fresh(); asGM();
  const ff = effectOn('Outlined', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [ff]})]);
  let ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  assert.equal(P.currentSession().form.mode, 1); assert.match(P.__panel.html(), /Faerie Fire on Orc/);
  P.__panel.submitAttack(); await ctl.promise; await settle(); assert.deepEqual(deletions, []);
  fresh(); asGM();
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  ctl = await rollAttack(mkActivity(mkActor({statuses: new Set(['poisoned'])}))); ctl.targets = [msgTarget('Orc')];
  const s = P.currentSession(); assert.equal(s.form.mode, 0); assert.match(P.__panel.html(), /Result: Normal\. Advantage and disadvantage cancel out/);
  P.__panel.submitAttack(); const rolls = await ctl.promise; await settle();
  assert.equal(rolls[0].options.advantageMode, 0); assert.deepEqual(deletions, [gb.uuid], 'it was had, so it ends');
});
test('option off: no detection, no consumption, dnd5e\'s own mode only', async () => {
  fresh(); asGM(); store.set('attackPanelAutoMode', false);
  const gb = effectOn('Guiding Bolt', 'Actor.Orc');
  game.user.targets = new Set([targetToken('Orc', {effects: [gb]})]);
  const ctl = await rollAttack(mkActivity(mkActor({statuses: new Set(['poisoned'])}))); ctl.targets = [msgTarget('Orc')];
  const s = P.currentSession(); assert.equal(s.form.mode, 0); assert.doesNotMatch(P.__panel.html(), /Guiding Bolt/);
  P.__panel.submitAttack(); await ctl.promise; await settle(); assert.deepEqual(deletions, []);
});
test('dnd5e\'s own advantage from the roll config is combined with ours', async () => {
  fresh(); asGM();
  game.user.targets = new Set([targetToken('Orc', {statuses: ['invisible']})]);
  const activity = mkActivity(mkActor());
  const config = {subject: activity, hookNames: ['attack', ''], attackMode: 'oneHanded', rolls: [{parts: ['@mod'], data: {}, options: {advantage: true}}]};
  const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [], ammunitionOptions: [], attackModeOptions: [], masteryOptions: [], buildConfig: () => {}}};
  const message = {data: {flavor: 'x', speaker: {}, system: {targets: []}}};
  Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
  const pending = dialog.applicationClass.configure(config, dialog, message); await settle();
  const s = P.currentSession(); s.ui.fold = true;
  assert.equal(s.form.mode, 0, 'dnd5e advantage and the invisible target cancel'); assert.match(P.__panel.html(), /Advantage: your character, the item or a held key \(dnd5e\)\./);
  P.__panel.cancel(); await pending;
});
test('a mode chosen by hand stays; the Why list says what was suggested; changing targets recomputes only while untouched', async () => {
  fresh(); asGM();
  game.user.targets = new Set([targetToken('Orc', {effects: [effectOn('Guiding Bolt', 'Actor.Orc')]})]);
  const ctl = await rollAttack(mkActivity(mkActor())); const s = P.currentSession();
  assert.equal(s.form.mode, 1);
  s.form.mode = 0; s.form.touched.mode = true; P.__panel.refresh();
  assert.equal(s.form.mode, 0); assert.match(P.__panel.html(), /You chose Normal; the panel suggested Advantage\./);
  P.__panel.submitAttack(); const rolls = await ctl.promise; assert.equal(rolls[0].options.advantageMode, 0);
  await settle(); assert.equal(deletions.length, 1, 'the effect still ends: the attack roll was made against the creature');
  fresh(); asGM();
  const ctl2 = await rollAttack(mkActivity(mkActor())); const s2 = P.currentSession();
  assert.equal(s2.form.mode, 0);
  game.user.targets = new Set([targetToken('Orc', {statuses: ['blinded']})]); P.onTargetsChanged();
  assert.equal(s2.form.mode, 1, 'targeting a Blinded creature moves it to Advantage'); P.__panel.cancel(); await ctl2.promise;
});
test('a failing detection falls back to dnd5e\'s mode, logs once, and the panel still opens', async () => {
  fresh(); asGM();
  const warns = []; const keep = console.warn; console.warn = (...a) => warns.push(a.join(' '));
  const bad = {get name() { throw new Error('boom'); }, disabled: false};
  game.user.targets = new Set([targetToken('Orc', {effects: [bad]})]);
  const ctl = await rollAttack(mkActivity(mkActor())); const s = P.currentSession();
  P.__panel.refresh(); P.__panel.refresh();
  console.warn = keep;
  assert.equal(s.form.mode, 0); assert.equal(s.grants, null); assert.match(P.__panel.html(), /Roll attack/);
  assert.equal(warns.filter(w => /could not be worked out/.test(w)).length, 1);
  P.__panel.cancel(); await ctl.promise;
});
test('reminders in the panel: the Invisible attacker is applied (not a reminder) while automatic detection is on', async () => {
  fresh(); asGM();
  const ctl = await rollAttack(mkActivity(mkActor({statuses: new Set(['invisible', 'frightened'])})));
  const html = P.__panel.html();
  assert.equal(P.currentSession().form.mode, 1); assert.doesNotMatch(html, /Reminder: you are Invisible/); assert.match(html, /you are Invisible/);
  assert.match(html, /Frightened/, 'Frightened stays a rule reminder row');
  P.__panel.cancel(); await ctl.promise;
});

/* ================= the attack recap on the damage steps ================= */
test('result and damage on one surface: big HIT banner, d20 value and total, targets beneath, kept after damage is rolled', async () => {
  fresh(); asGM(); rolledDice = [13];
  game.user.targets = new Set([targetToken('Orc')]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const s = P.currentSession(); assert.equal(s.step, 'result');
  let html = P.__panel.html();
  assert.match(html, /aria-label="Attack result"/); assert.match(html, /agp-banner agp-banner--hit" role="status" aria-live="polite"><i class="fa-solid fa-check"[^>]*><\/i> HIT/);
  assert.match(html, /<span class="agp-die is-kept">13<\/span>/); assert.match(html, /agp-big">17</);
  assert.match(html, /Orc/); assert.match(html, /<span class="ag-badge ag-badge--ok">Hit<\/span>/);
  P.__panel.startDamage(); await settle(); P.__panel.submitDamage(); await settle(); assert.equal(s.step, 'rolled');
  html = P.__panel.html();
  assert.match(html, /aria-label="Attack result"/); assert.match(html, /agp-banner--hit/); assert.match(html, /<strong>7<\/strong>/);
});
test('a critical hit is text plus icon (CRITICAL HIT, burst), never colour alone', async () => {
  fresh(); asGM(); rolledDice = [20];
  game.user.targets = new Set([targetToken('Orc')]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  P.__panel.submitAttack(); await ctl.promise; await settle();
  const html = P.__panel.html();
  assert.match(html, /agp-banner--crit"[^>]*><i class="fa-solid fa-burst" aria-hidden="true"><\/i> CRITICAL HIT/); assert.match(html, /<span class="agp-die is-kept is-nat">20<\/span>/);
  assert.match(html, /<span class="ag-badge ag-badge--ok">Critical hit<\/span>/);
  P.__panel.cancel();
});
test('the Situational Bonus field is the same markup on the attack and the damage step; the attack formula is a large element', async () => {
  fresh(); asGM(); rolledDice = [13];
  game.user.targets = new Set([targetToken('Orc')]);
  const ctl = await rollAttack(mkActivity(mkActor())); ctl.targets = [msgTarget('Orc')];
  const label = h => (h.match(/<label class="ag-field">Situational Bonus<input type="text" name="[^"]+" value="[^"]*" inputmode="text" autocomplete="off" placeholder="\+1d4 or \+2"><\/label>/) ?? [])[0];
  const s = P.currentSession(); s.ui.fold = true;
  assert.match(P.__panel.html(), /<legend>Situational Bonus<\/legend>/); assert.match(P.__panel.html(), /name="situational"/); assert.match(P.__panel.html(), /<div class="agp-formula"><span class="agp-label">Attack roll<\/span><code data-agp-formula>/);
  P.__panel.submitAttack(); await ctl.promise; await settle();
  P.__panel.startDamage(); await settle(); s.ui.fold = true;
  assert.ok(label(P.__panel.html()), 'damage step'); assert.match(P.__panel.html(), /<span class="f">1d8/);
  const css = readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8');
  assert.match(css, /\.agp-formula code \{font-size:calc\(var\(--ag-text-xl\) \* 1\.2\)/); assert.doesNotMatch(css.split('0.41.1 Why list')[1], /#[0-9a-f]{3,6}\b|\d+px/i);
  P.__panel.cancel();
});
test('structure: version strings, README documents the flag and the tables, CHANGELOG, no status words', () => {
  const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.equal(JSON.parse(read('../module.json')).version, MODULE_VERSION);
  const readme = read('../README.md');
  for (const w of ['grantsAttack', 'roll-grants-table.mjs', 'attackPanelAutoMode', 'consume-grant', 'TARGET_EFFECT_GRANTS']) assert.ok(readme.includes(w), w);
  const src = ['roll-grants-core.mjs', 'roll-grants-table.mjs', 'attack-panel.mjs'].map(f => read(`../scripts/${f}`).replace(/\/\*[\s\S]*?\*\//g, '')).join('');
  assert.doesNotMatch(src, /\b(Alpha|Beta|Preview)\b/);
  assert.match(read('../scripts/main.mjs'), /'consume-grant'/);
});
