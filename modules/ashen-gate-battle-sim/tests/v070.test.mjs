// Battle Sim 0.7.0: skip labels and the generic effect rule. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkScene, mkEffect} from './fx-world.mjs';
import {buildOption, readActions} from '../scripts/foundry-world.mjs';
import {notCombat, slug, skipLabel, activationSkip} from '../scripts/skips.mjs';
import {readEffects, buffValue, hasValue} from '../scripts/effect-rule.mjs';
import {chooseAction, chooseBuff} from '../scripts/ai.mjs';
import {describe} from '../scripts/log.mjs';
import {buildReport} from '../scripts/report.mjs';
import {creature, sword} from './fake-world.mjs';
import {DEFAULT_RULES} from '../scripts/plan.mjs';

globalThis.Roll = class { constructor(f) { this.f = String(f); } evaluateSync({maximize}) { const m = /^(\d+)d(\d+)$/.exec(this.f); if (m) return {total: maximize ? m[1] * m[2] : Number(m[1])}; const n = Number(this.f); if (!Number.isFinite(n)) throw new Error('bad'); return {total: n}; } };
const avg = f => { const m = /^(\d+)d(\d+)$/.exec(String(f)); if (m) return m[1] * (Number(m[2]) + 1) / 2; const n = Number(f); return Number.isFinite(n) ? n : null; };

/* ---------- 1. Labels ---------- */
test('non-combat features are labelled "not a combat action" by dnd5e identifier, and by an activation time of a minute or more', () => {
  for (const name of ['Light', 'Mending', 'Prestidigitation', 'Detect Magic', 'Identify', 'Alarm', 'Guidance', 'Mage Hand', 'Minor Illusion', 'Purify Food and Drink', 'Stonecunning', "Nystul's Magic Aura", 'Elementalism', 'See Invisibility', 'Disguise Self'])
    assert.equal(notCombat({name}, {activation: {type: 'action'}})?.kind, 'not-combat', name);
  assert.equal(slug("Nystul's Magic Aura"), 'nystuls-magic-aura');
  assert.equal(notCombat({name: 'Custom name', system: {identifier: 'light'}}, {activation: {type: 'action'}})?.kind, 'not-combat', 'the identifier counts');
  assert.match(notCombat({name: 'Ritual of X'}, {activation: {type: 'minute', value: 10}}).reason, /takes 10 minutes/);
  assert.equal(notCombat({name: 'Fire Bolt'}, {activation: {type: 'action'}}), null);
  assert.match(notCombat({name: 'Spare the Dying'}, {activation: {type: 'action'}}).reason, /Medicine/);
  assert.equal(skipLabel('not-combat'), 'Not a combat action');
});
test('buildOption carries the kind: not-combat, no-effect, unsupported, cannot-value', () => {
  const actor = {getRollData: () => ({})};
  const item = (name, effects = new Map()) => ({id: 'i', name, type: 'spell', system: {}, effects});
  const util = (extra = {}) => ({id: 'u', type: 'utility', activation: {type: 'action'}, effects: [], ...extra});
  assert.equal(buildOption(actor, item('Light'), util()).kind, 'not-combat');
  assert.equal(buildOption(actor, item('Mystery'), util()).kind, 'no-effect');
  assert.equal(buildOption(actor, item('Summoner'), {id: 's', type: 'summon', activation: {type: 'action'}}).kind, 'unsupported');
  assert.equal(buildOption(actor, item('Passive'), util({activation: {type: ''}})).kind, 'unsupported');
  assert.equal(activationSkip('reaction').kind, 'unsupported');
  const eff = mkEffect({name: 'Odd', statuses: [], system: {changes: [{key: 'system.traits.size', type: 'override', value: 'lg'}]}});
  const r = buildOption(actor, item('Enlarge', {get: () => eff}), util({effects: [{_id: 'e1'}]}));
  assert.equal(r.kind, 'cannot-value'); assert.match(r.skip, /system\.traits\.size/);
});
test('the log and Results say "not a combat action" for them, and group the table by kind', () => {
  const ev = {kind: 'skipped', actor: {name: 'Bren'}, what: 'Light', reason: 'Not a combat action.', skipKind: 'not-combat'};
  assert.match(describe(ev).text, /^\[not a combat action\] Bren: Light\./);
  assert.match(describe({...ev, skipKind: 'unsupported', reason: 'x'}).text, /^\[skipped\]/);
  const r = buildReport([{kind: 'start', sides: [{key: 'a', name: 'A'}], creatures: []}, ev, {...ev, actor: {name: 'Mara'}}, {kind: 'end', winner: null, reason: 'x', round: 1}]);
  assert.deepEqual(r.skippedTable.map(x => [x.label, x.count, x.creatures]), [['Not a combat action', 2, ['Bren', 'Mara']]]);
});

/* ---------- 2. Reading effects ---------- */
test('effect changes: damage dice, attack bonus, advantage and AC are read; unknown keys are listed, never guessed', () => {
  const r = readEffects([{name: 'Mark', changes: [
    {key: 'system.rolls.damage.mwak.bonus', type: 'add', value: '1d6'}, {key: 'system.bonuses.rwak.damage', mode: 2, value: '2'},
    {key: 'system.rolls.attack.all.bonus', type: 'add', value: '1d4'}, {key: 'system.rolls.attack.mwak.mode', type: 'add', value: '1'},
    {key: 'system.attributes.ac.bonus', type: 'add', value: '2'}, {key: 'system.attributes.movement.walk', type: 'add', value: '10'}], statuses: []}], avg);
  assert.equal(r.parts.damage, 5.5); assert.equal(r.parts.attack, 2.5); assert.equal(r.parts.ac, 2); assert.equal(r.parts.advantage, true);
  assert.deepEqual(r.ignored, ['system.attributes.movement.walk']);
  assert.equal(hasValue(readEffects([{changes: [{key: 'flags.dnd5e.x', type: 'add', value: '1'}]}], avg).parts), false);
  assert.equal(readEffects([{changes: [], statuses: ['invisible']}], avg).parts.advantage, true);
  assert.equal(readEffects([{changes: [{key: 'system.magicalBonus', type: 'add', value: '1'}]}], avg).parts.damage, 1);
});
test('the buff value uses only the numbers: damage x attacks x hit chance x rounds, capped at 3 rounds', () => {
  const off = {avg: 8, hit: 0.5, attacks: 2};
  const v = buffValue({damage: 3.5, attack: 0, ac: 0, advantage: false}, {off, rounds: 100});
  assert.equal(v.value, 3.5 * 2 * 0.5 * 3);
  assert.equal(buffValue({damage: 3.5, attack: 0, ac: 0}, {off, rounds: 1}).value, 3.5);
  assert.equal(buffValue({damage: 3.5, attack: 0, ac: 0}, {off: {attacks: 0}}).value, 0, 'no attacks, no damage value');
  assert.ok(buffValue({damage: 0, attack: 0, ac: 2, advantage: false}, {off, threat: 10}).value > 0);
  assert.ok(buffValue({damage: 0, attack: 0, ac: 0, advantage: true}, {off}).value > 0);
});

/* ---------- 3. AI ---------- */
const buffOpt = (over = {}) => ({key: 'm', itemId: 'ib', activityId: 'u1', name: "[TEST] Mark", kind: 'buff', slot: 'bonus', melee: false, range: 5, selfOnly: false, leveled: false, avg: 0, affordable: true,
  buff: {mode: 'effect', parts: {attack: 0, damage: 3.5, ac: 0, advantage: false}, rounds: 100, understood: ['+3.5 damage'], ignored: [], concentration: false, effectNames: ['Mark'], profileId: 'e1'}, ...over});
const mkView = list => ({cellFt: 5, creatures: list, grid: {sees: () => true}, lastTargets: new Map(), ai: {useEffects: true}, reachFor: () => new Map(), friendlyFire: {avoid: true, weight: 1, margin: 20}});
test('a bonus-action damage buff is used on a fighter in the fight, with a plain Why from the numbers', () => {
  const me = creature('a', 'Ranger', 'a', {i: 0, j: 0}, {options: [sword, buffOpt()]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1});
  const c = chooseAction(me, mkView([me, foe]), 'bonus');
  assert.equal(c.option.kind, 'buff'); assert.equal(c.targetId, 'a');
  assert.match(c.why, /\+3\.5 damage x 1 attack x \d+% to hit x 3 rounds/);
  assert.equal(chooseAction(me, {...mkView([me, foe]), ai: {useEffects: false}}, 'bonus'), null, 'the Setup switch turns it off');
});
test('it goes to the ally who benefits most, never twice, and not while concentrating on something else', () => {
  const me = creature('a', 'Bard', 'a', {i: 0, j: 0}, {options: [buffOpt({range: 30})]});
  const fighter = creature('b', 'Fighter', 'a', {i: 0, j: 1}, {options: [{...sword, avg: 12, itemId: 'w'}]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 2});
  const c = chooseBuff(me, mkView([me, fighter, foe]), 'bonus', null);
  assert.equal(c.targetId, 'b');
  assert.equal(chooseBuff(me, mkView([me, {...fighter, fx: [{name: 'Mark', sourceId: 'a'}]}, foe]), 'bonus', null), null, 'already on the only candidate');
  const conc = buffOpt({buff: {...buffOpt().buff, concentration: true}});
  assert.equal(chooseBuff({...me, options: [conc], concentrating: true}, mkView([me, fighter, foe]), 'bonus', null), null);
  assert.equal(chooseBuff(me, mkView([me, fighter]), 'bonus', null), null, 'no enemies, no buff');
});
test('an action buff must beat the best attack; it does not replace a better attack', () => {
  const act = buffOpt({slot: 'action', buff: {...buffOpt().buff, parts: {attack: 0, damage: 1, ac: 0, advantage: false}}});
  const me = creature('a', 'Mage', 'a', {i: 0, j: 0}, {options: [sword, act]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1});
  assert.equal(chooseAction(me, mkView([me, foe]), 'action').option.kind, 'attack');
});

/* ---------- 4. Foundry glue ---------- */
function buffScene({changes, type = 'utility', affects = 'self', activation = 'bonus'} = {}) {
  const s = mkScene();
  s.effects.buff = mkEffect({name: 'Mark', statuses: [], system: {changes: changes ?? [{key: 'system.rolls.damage.mwak.bonus', type: 'add', value: '1d6'}]}});
  const act = {id: 'u1', type, activation: {type: activation}, effects: [{_id: 'buff', getEffect: async () => s.effects.buff}], target: {affects: {type: affects}}, range: {units: 'self'}, uuid: 'Item.ib.Activity.u1',
    async use() { return {ok: true}; }, getAppliedEffectChanges: () => ({}), getRollData: () => ({})};
  const item = {id: 'ib', name: 'Mark', type: 'feat', uuid: 'Item.ib', getFlag: () => undefined, system: {activities: new Map([['u1', act]])}, effects: {get: k => s.effects[k]}};
  s.attacker.items.set('ib', item);
  return {...s, act, item};
}
test('readActions turns a self-buff Utility activity into a buff option; the effect is created on the user through the existing engine', async () => {
  const s = buffScene();
  const read = readActions(s.attacker);
  const o = read.options.find(x => x.kind === 'buff');
  assert.ok(o, JSON.stringify(read.skipped)); assert.equal(o.slot, 'bonus'); assert.equal(o.selfOnly, true); assert.equal(o.buff.parts.damage, 3.5);
  const res = await s.world.perform('att', o, 'att');
  assert.equal(res.ok, true); assert.equal(res.type, 'buff');
  assert.equal(res.effects[0].applied, true);
  const made = s.calls.filter(c => c[0] === 'create');
  assert.equal(made.length, 1); assert.equal(made[0][1], 'att');
  assert.equal(made[0][3][0].flags['ashen-gate-battle-sim'].fx.sourceId, 'att');
});
test('a Utility activity with no readable change is skipped with the keys named; an enemy-target effect is not valued', () => {
  const odd = readActions(buffScene({changes: [{key: 'system.traits.size', type: 'override', value: 'lg'}]}).attacker);
  assert.ok(!odd.options.some(o => o.kind === 'buff'));
  assert.ok(odd.skipped.some(k => k.kind === 'cannot-value' && /system\.traits\.size/.test(k.reason)));
  const foe = readActions(buffScene({affects: 'enemy'}).attacker);
  assert.ok(foe.skipped.some(k => k.kind === 'cannot-value' && /enemy/.test(k.reason)));
});
test('an Enchant activity is used only for a magical bonus; its enchantment goes on the target weapon through dnd5e', async () => {
  const s = buffScene({type: 'enchant', changes: [{key: 'system.magicalBonus', type: 'add', value: '1'}], affects: 'creature'});
  const o = readActions(s.attacker).options.find(x => x.kind === 'buff');
  assert.equal(o.buff.mode, 'enchant'); assert.equal(o.buff.parts.damage, 1);
  const weapon = {id: 'w', name: 'Sword', type: 'weapon'};
  s.attacker.items.set('w', weapon);
  let applied = null;
  s.act.applyEnchantment = async (profile, item) => { applied = [profile, item.id]; return {name: 'Magic Weapon'}; };
  s.act.canEnchant = () => true;
  const res = await s.world.perform('att', o, 'att', {enchantItemId: 'w'});
  assert.deepEqual(applied, ['buff', 'w']); assert.equal(res.ok, true); assert.equal(res.effects[0].applied, true);
  const other = buffScene({type: 'enchant', changes: [{key: 'system.damage.base.types', type: 'add', value: 'fire'}]});
  assert.ok(readActions(other.attacker).skipped.some(k => k.kind === 'cannot-value'));
});
test('the Setup switch exists and is on by default', () => { assert.equal(DEFAULT_RULES.aiUseEffects, true); });
