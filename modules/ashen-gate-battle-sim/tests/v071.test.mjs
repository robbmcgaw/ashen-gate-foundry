// Battle Sim 0.7.1: reactions, survive at 1 HP, Sneak Attack, extra action, bonus-action Dash and Disengage. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkScene, mkEffect} from './fx-world.mjs';
import {readActions} from '../scripts/foundry-world.mjs';
import {readFeatures, reactionProblems, onDefeatProblems, sneakAttackProblems, extraActionProblems, bonusMoveProblems, featureProblems, decideReaction, surviveApplies, sneakApplies} from '../scripts/combat-flags.mjs';
import {expectedDamage} from '../scripts/ai.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {describe} from '../scripts/log.mjs';
import {creature, fakeWorld, setupFor, sword} from './fake-world.mjs';
import {DEFAULT_RULES} from '../scripts/plan.mjs';

globalThis.Roll = class { constructor(f) { this.f = String(f); } evaluateSync({maximize}) { const m = /^(\d+)d(\d+)$/.exec(this.f); return {total: m ? (maximize ? m[1] * m[2] : Number(m[1])) : Number(this.f)}; } async evaluate() { return {total: 3}; } };
const NS = 'ashen-gate-battle-sim';
const item = (name, over = {}) => ({id: name, name, type: 'feat', system: {activities: [], ...(over.system ?? {})}, effects: [], flags: {}, ...over, ...(over.system ? {system: {activities: [], ...over.system}} : {})});

/* ---------- 1. Flag shapes ---------- */
test('flag shapes are closed: valid ones pass, typos and out-of-range values are named', () => {
  assert.deepEqual(reactionProblems({trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 5}}), []);
  assert.deepEqual(reactionProblems({trigger: 'attackHitSelf', effect: {kind: 'reduceDamage', formula: '1d8 + 3'}}), []);
  assert.deepEqual(reactionProblems({trigger: 'attackHitSelf', attackKind: 'melee', effect: {kind: 'halveDamage'}}), []);
  assert.match(reactionProblems({trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 0}}).join(), /value/);
  assert.match(reactionProblems({trigger: 'attackHitSelf', effect: {kind: 'nope'}}).join(), /effect\.kind/);
  assert.match(reactionProblems({trigger: 'attackHitSelf', effect: {kind: 'halveDamage'}, x: 1}).join(), /unknown key "x"/);
  assert.deepEqual(onDefeatProblems({trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 1}), []);
  assert.deepEqual(onDefeatProblems({trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 1, maxDamage: 25}), []);
  assert.match(onDefeatProblems({trigger: 'wouldReachZero', kind: 'surviveAt', setHp: 1, maxDamage: 500}).join(), /maxDamage/);
  assert.deepEqual(sneakAttackProblems({}), []); assert.match(sneakAttackProblems({activity: 3}).join(), /activity/);
  assert.deepEqual(extraActionProblems({count: 1}), []); assert.match(extraActionProblems({count: 3}).join(), /count/);
  assert.deepEqual(bonusMoveProblems({dash: true}), []); assert.match(bonusMoveProblems({dash: 'yes'}).join(), /true or false/);
  assert.deepEqual(featureProblems({flags: {[NS]: {multiattack: {}, saveEnds: []}}}), [], 'other contract flags are not checked here');
});

/* ---------- 2. Reading: flag first, then dnd5e structure; a name alone is never enough ---------- */
test('a flag is read first; an invalid flag is ignored and reported, never repaired', () => {
  const ok = item('Guard', {flags: {[NS]: {reaction: {trigger: 'attackHitSelf', effect: {kind: 'reduceDamage', formula: '1d8+3'}}}}, system: {activities: [{id: 'r', type: 'utility', activation: {type: 'reaction'}}]}});
  const f = readFeatures([ok]);
  assert.equal(f.reactions.length, 1); assert.equal(f.reactions[0].source, 'flag'); assert.equal(f.reactions[0].activityId, 'r');
  const bad = item('Guard', {flags: {[NS]: {reaction: {trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 99}}}}});
  const g = readFeatures([bad]);
  assert.equal(g.reactions.length, 0); assert.match(g.problems[0].problem, /value/);
});
test('PC data: a reaction activity with an AC effect reads as Shield, one with a resistance effect reads as Absorb Elements', () => {
  const shield = item('Shield', {system: {activities: [{id: 'r', type: 'utility', activation: {type: 'reaction'}}]}, effects: [{system: {changes: [{key: 'system.attributes.ac.bonus', type: 'add', value: '5'}]}}]});
  const absorb = item('Absorb Elements', {system: {activities: [{id: 'r', type: 'utility', activation: {type: 'reaction'}}]}, effects: [{system: {changes: [{key: 'system.traits.dr.value', type: 'add', value: 'acid, fire'}]}}]});
  const f = readFeatures([shield, absorb]);
  assert.deepEqual(f.reactions.map(r => [r.source, r.effect.kind, r.effect.value ?? r.effect.types]), [['data', 'acBonus', 5], ['data', 'halveDamage', ['acid', 'fire']]]);
});
test('a name or identifier alone reads nothing: a Parry with no AC effect, a Shield with no reaction, a Sneak Attack with no damage activity', () => {
  const parry = item('Parry', {system: {activities: [{id: 'r', type: 'utility', activation: {type: 'reaction'}}]}});
  const shieldNoReaction = item('Shield', {effects: [{system: {changes: [{key: 'system.attributes.ac.bonus', type: 'add', value: '5'}]}}]});
  const sneakNoDamage = item('Sneak Attack', {system: {identifier: 'sneak-attack', activities: []}});
  const surgeNoUses = item('Action Surge', {system: {identifier: 'action-surge', activities: [{id: 'a', type: 'utility'}]}});
  const cunningNoBonus = item('Cunning Action', {system: {identifier: 'cunning-action', activities: [{id: 'a', type: 'utility', activation: {type: 'action'}}]}});
  const f = readFeatures([parry, shieldNoReaction, sneakNoDamage, surgeNoUses, cunningNoBonus]);
  assert.deepEqual([f.reactions.length, f.sneak, f.surge, f.bonusMove, f.survive], [0, null, null, null, null]);
});
test('PC data: identifier together with structure reads Sneak Attack, Action Surge, Cunning Action and Relentless Endurance', () => {
  const f = readFeatures([
    item('Sneak Attack', {system: {identifier: 'sneak-attack', activities: [{id: 'd', type: 'damage', activation: {type: ''}}]}}),
    item('Action Surge', {system: {identifier: 'action-surge', uses: {max: 1, value: 1}, activities: [{id: 'a', type: 'utility', activation: {type: 'special'}}]}}),
    item('Cunning Action', {system: {identifier: 'cunning-action', activities: [{id: 'a', type: 'utility', activation: {type: 'bonus'}}]}}),
    item('Relentless Endurance', {system: {identifier: 'relentless-endurance', uses: {max: 1, value: 1}, activities: []}})]);
  assert.equal(f.sneak.activity, 'd'); assert.equal(f.surge.activityId, 'a'); assert.deepEqual([f.bonusMove.dash, f.bonusMove.disengage], [true, true]); assert.equal(f.survive.maxDamage, null);
  assert.ok([f.sneak, f.surge, f.bonusMove, f.survive].every(x => x.source === 'data'));
});
test('readActions does not list a read feature as skipped, lists an invalid flag as needs-data, and offers Action Surge as an option', () => {
  const surge = item('Action Surge', {id: 'sg', system: {identifier: 'action-surge', uses: {max: 1, value: 1}, activities: new Map([['a', {id: 'a', type: 'utility', activation: {type: 'special'}}]])}});
  const shield = item('Shield', {id: 'sh', type: 'spell', system: {level: 1, activities: new Map([['r', {id: 'r', type: 'utility', activation: {type: 'reaction'}}]])}, flags: {[NS]: {reaction: {trigger: 'attackHitSelf', effect: {kind: 'acBonus', value: 5}}}}});
  const broken = item('Odd', {flags: {[NS]: {extraAction: {count: 9}}}, system: {activities: new Map([['a', {id: 'a', type: 'utility', activation: {type: 'action'}}]])}});
  const r = readActions({items: new Map([['sg', surge], ['sh', shield], ['bk', broken]]), getRollData: () => ({})});
  assert.ok(r.options.some(o => o.kind === 'surge' && o.slot === 'surge'));
  assert.ok(!r.skipped.some(s => s.name === 'Shield' || s.name === 'Action Surge'));
  assert.ok(r.skipped.some(s => s.name === 'Odd' && s.kind === 'needs-data' && /count must be 1/.test(s.reason)));
});

/* ---------- 3. Pure decisions ---------- */
test('a Shield style reaction is used only when it turns the hit into a miss, never against a natural 20', () => {
  const e = {kind: 'acBonus', value: 5};
  assert.equal(decideReaction({effect: e, total: 15, ac: 12, nat20: false}).use, true);
  assert.equal(decideReaction({effect: e, total: 17, ac: 12, nat20: false}).use, false);
  assert.equal(decideReaction({effect: e, total: 25, ac: 12, nat20: true}).use, false);
  assert.equal(decideReaction({effect: e, total: 8, ac: 12, nat20: false}).use, false);
});
test('a damage reaction is used when it saves a quarter of current HP or keeps the creature up', () => {
  const half = {kind: 'halveDamage'};
  assert.equal(decideReaction({effect: half, damage: 4, hp: 40}).use, false);
  assert.equal(decideReaction({effect: half, damage: 20, hp: 30}).use, true);
  assert.equal(decideReaction({effect: half, damage: 40, hp: 30}).use, true);
  assert.equal(decideReaction({effect: half, damage: 40, hp: 30, typeCovered: false}).use, false);
  assert.equal(decideReaction({effect: {kind: 'reduceDamage', formula: '1d8'}, damage: 10, hp: 12, reduction: 5}).use, true);
});
test('survive at 1 HP: within its limit, or not killed outright (2024); never when massive damage kills', () => {
  assert.equal(surviveApplies({amount: 12, hp: 10, max: 40}).applies, true);
  assert.equal(surviveApplies({amount: 60, hp: 10, max: 40}).applies, false);
  assert.equal(surviveApplies({amount: 60, hp: 10, max: 40, maxDamage: 80}).applies, true);
  assert.equal(surviveApplies({amount: 5, hp: 10, max: 40}).applies, false, 'not reduced to 0');
});
test('Sneak Attack needs advantage or an adjacent ally, a finesse or ranged weapon, no disadvantage, once a turn', () => {
  const base = {advantage: false, disadvantage: false, allyAdjacent: false, weaponOk: true, used: false};
  assert.equal(sneakApplies(base).applies, false);
  assert.equal(sneakApplies({...base, advantage: true}).applies, true);
  assert.equal(sneakApplies({...base, allyAdjacent: true}).applies, true);
  assert.equal(sneakApplies({...base, allyAdjacent: true, disadvantage: true}).applies, false);
  assert.equal(sneakApplies({...base, advantage: true, weaponOk: false}).applies, false);
  assert.equal(sneakApplies({...base, advantage: true, used: true}).applies, false);
});

/* ---------- 4. Foundry glue ---------- */
const act = (id, type, activation, extra = {}) => ({id, type, activation: {type: activation}, effects: [], uuid: `Item.x.Activity.${id}`, async use() { return {ok: true}; }, getAppliedEffectChanges: () => ({}), getRollData: () => ({}), ...extra});
function withShield(opts = {}) {
  const s = mkScene(opts);
  s.effects.shield = mkEffect({name: 'Shield', statuses: [], system: {changes: [{key: 'system.attributes.ac.bonus', type: 'add', value: '5'}]}});
  const ract = act('r1', 'utility', 'reaction', {effects: [{_id: 'shield', getEffect: async () => s.effects.shield}]});
  s.victim.items.set('sh', {id: 'sh', name: 'Shield', type: 'spell', uuid: 'Item.sh', getFlag: () => undefined, flags: {}, system: {level: 1, method: 'spell', prepared: 1, activities: new Map([['r1', ract]])}, effects: {get: k => s.effects[k], values: () => [s.effects.shield]}});
  return {...s, ract};
}
const attackOpt = {itemId: 'i1', activityId: 'a1', kind: 'attack', key: 'i1.a1', name: 'i1', avg: 4, melee: true};
test('Shield: the hit becomes a miss, the effect is created on the target, and it is the only reaction that round', async () => {
  const s = withShield({attackTotal: 15});
  const pool = new Set();
  const res = await s.world.perform('att', attackOpt, 'vic', {reactions: pool});
  assert.equal(res.details.hit, false);
  assert.equal(res.reactions[0].name, 'Shield'); assert.match(res.reactions[0].why, /\+5 AC turns the 15 into a miss against AC 17/);
  assert.equal(res.reactions[0].effects[0].applied, true);
  assert.ok(pool.has('vic'));
  assert.equal(s.victim.system.attributes.hp.value, 40);
  const again = await s.world.perform('att', attackOpt, 'vic', {reactions: pool});
  assert.equal(again.reactions.length, 0, 'the reaction is spent');
  assert.equal(again.details.hit, true);
});
test('Shield is not used when it would not change the result', async () => {
  const high = withShield({attackTotal: 20});
  const r = await high.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(r.reactions.length, 0); assert.equal(r.details.hit, true);
});
test('Shield is not used with the Setup switch off', async () => {
  const s = withShield({attackTotal: 15, worldRules: {aiUseReactions: false}});
  const r = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(r.reactions.length, 0); assert.equal(r.details.hit, true);
});
test('Absorb Elements style: half the damage when it matters; the type must be covered', async () => {
  const s = mkScene({attackTotal: 18});
  s.victim.system.attributes.hp.value = 6;
  s.victim.calculateDamage = list => ({amount: list.reduce((n, d) => n + d.value, 0)});
  const ract = act('r1', 'utility', 'reaction');
  s.victim.items.set('ab', {id: 'ab', name: 'Absorb Elements', type: 'spell', uuid: 'Item.ab', getFlag: () => undefined, flags: {[NS]: {reaction: {trigger: 'attackHitSelf', effect: {kind: 'halveDamage'}}}}, system: {level: 1, method: 'spell', prepared: 1, activities: new Map([['r1', ract]])}, effects: {get: () => null}});
  const res = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(res.reactions[0].kind, 'halveDamage'); assert.equal(s.victim.system.attributes.hp.value, 4, '4 damage halved to 2');
});
test('Relentless: damage that would drop it to 0 leaves 1 HP, spends the use once, and logs why', async () => {
  const s = mkScene({attackTotal: 18});
  s.victim.system.attributes.hp.value = 3;
  const updates = [];
  s.victim.update = async u => { updates.push(u); if (u['system.attributes.hp.value'] !== undefined) s.victim.system.attributes.hp.value = u['system.attributes.hp.value']; };
  const it = {id: 'rl', name: 'Relentless Endurance', type: 'feat', uuid: 'Item.rl', flags: {}, getFlag: () => undefined, system: {identifier: 'relentless-endurance', uses: {max: 1, value: 1, spent: 0}, activities: new Map()}, effects: {get: () => null}, async update(u) { updates.push(u); it.system.uses.value = 0; it.system.uses.spent = 1; }};
  s.victim.items.set('rl', it);
  const res = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(s.victim.system.attributes.hp.value, 1);
  assert.equal(res.survives[0].used, true); assert.match(res.survives[0].why, /not killed outright/);
  assert.ok(updates.some(u => u['system.uses.spent'] === 1));
  s.victim.system.attributes.hp.value = 3;
  const res2 = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(s.victim.system.attributes.hp.value, 0, 'no use left');
  assert.equal(res2.survives?.length ?? 0, 0);
  assert.match(describe({kind: 'survive', actor: {name: 'Orc'}, option: 'Relentless Endurance', used: true, why: 'x'}).text, /stays on its feet at 1 HP/);
});
test('Sneak Attack: extra damage once a turn with advantage on a finesse weapon, again after the next turn starts', async () => {
  const s = mkScene({attackTotal: 18, targetStatuses: ['prone']});
  const weapon = s.attacker.items.get('i1');
  weapon.type = 'weapon'; weapon.system.properties = new Set(['fin']);
  const sneakAct = act('sd', 'damage', '', {async rollDamage() { return [{total: 7, options: {type: 'piercing'}}]; }});
  s.attacker.items.set('sn', {id: 'sn', name: 'Sneak Attack', type: 'feat', uuid: 'Item.sn', flags: {}, getFlag: () => undefined, system: {identifier: 'sneak-attack', activities: new Map([['sd', sneakAct]])}, effects: {get: () => null}});
  const res = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(res.details.sneak.name, 'Sneak Attack'); assert.equal(s.victim.system.attributes.hp.value, 40 - 4 - 7);
  assert.match(describe({kind: 'attack', actor: {name: 'R'}, target: {name: 'V'}, option: 'Dagger', total: 18, ac: 12, hit: true, damage: 11, sneak: res.details.sneak, targetHp: {before: 40, after: 29}, why: ''}).text, /Sneak Attack adds extra damage \(the attack has advantage\)/);
  const second = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.equal(second.details.sneak, undefined);
  s.world.beginTurn('att');
  const third = await s.world.perform('att', attackOpt, 'vic', {reactions: new Set()});
  assert.ok(third.details.sneak);
});
test('the AI counts Sneak Attack only when it would apply, and not with the Setup switch off', () => {
  const me = creature('r', 'Rogue', 'a', {i: 0, j: 0}, {sneak: {avg: 7}, options: [{...sword, itemType: 'weapon', finesse: true}]});
  const foe = creature('f', 'Foe', 'b', {i: 0, j: 1});
  const ally = creature('al', 'Ally', 'a', {i: 0, j: 2});
  const view = (ai = {}) => ({cellFt: 5, creatures: [me, foe, ally], grid: {sees: () => true}, ai});
  const withAlly = expectedDamage(me.options[0], foe, {me, view: view(), at: me.cell});
  const alone = expectedDamage(me.options[0], foe, {me, view: {...view(), creatures: [me, foe]}, at: me.cell});
  assert.ok(withAlly.ev > alone.ev); assert.match(withAlly.why, /Sneak Attack/);
  assert.equal(expectedDamage(me.options[0], foe, {me, view: view({valueSneak: false}), at: me.cell}).ev, alone.ev);
});

/* ---------- 5. Engine: Action Surge and Cunning Action ---------- */
async function play(creatures, rules = {}, rolls = []) {
  const world = fakeWorld(creatures, {rolls});
  const engine = createEngine({world, setup: setupFor(['a', 'b'], {roundCap: 1, ...rules}), speed: () => 'instant'});
  const { events } = await engine.run();
  return {events, world};
}
const surgeOpt = {key: 'surge', itemId: 'sg', activityId: 'a', name: 'Action Surge', kind: 'surge', slot: 'surge', melee: false, leveled: false, avg: 0, affordable: true};
test('Action Surge: after an attack the creature spends the feature for a second action, once', async () => {
  const a = creature('a', 'Fighter', 'a', {i: 0, j: 0}, {options: [sword, surgeOpt]});
  const b = creature('b', 'Foe', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100, options: []});
  const { events, world } = await play([a, b]);
  const mine = world.log.performs.filter(p => p[0] === 'a').map(p => p[1]);
  assert.deepEqual(mine, ['sword', 'surge', 'sword']);
  assert.ok(events.some(e => e.kind === 'surge' && /second action/.test(e.why)));
  const off = await play([creature('a', 'Fighter', 'a', {i: 0, j: 0}, {options: [sword, surgeOpt]}), creature('b', 'Foe', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100, options: []})], {aiUseExtraAction: false});
  assert.deepEqual(off.world.log.performs.filter(p => p[0] === 'a').map(p => p[1]), ['sword']);
});
test('Cunning Action Dash: a creature that must Dash to reach its target uses the bonus action and still attacks', async () => {
  const mk = bonusMove => [creature('a', 'Rogue', 'a', {i: 0, j: 0}, {bonusMove}), creature('b', 'Foe', 'b', {i: 0, j: 8}, {hp: 100, maxHp: 100, options: []})];
  const withDash = await play(mk({dash: true, disengage: false}));
  assert.ok(withDash.events.some(e => e.kind === 'note' && /Dashes \(Cunning Action style\)/.test(e.text)));
  assert.ok(withDash.world.log.performs.some(p => p[0] === 'a' && p[1] === 'sword'));
  const without = await play(mk(null));
  assert.ok(!without.world.log.performs.some(p => p[0] === 'a'), 'the Dash used the action');
});
test('Cunning Action Disengage: leaving an enemy\'s reach provokes nothing, with a Why', async () => {
  const mk = bonusMove => [creature('a', 'Rogue', 'a', {i: 0, j: 0}, {bonusMove, params: {target: 'lowest-hp', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any'}}),
    creature('b', 'Guard', 'b', {i: 0, j: 1}, {hp: 100, maxHp: 100}), creature('c', 'Weak', 'b', {i: 3, j: 0}, {hp: 3, maxHp: 3, options: []})];
  const dis = await play(mk({dash: false, disengage: true}));
  const opp = es => es.filter(e => e.opportunity).length;
  const base = await play(mk(null));
  assert.ok(opp(base.events) >= 1, 'without it the Guard gets an opportunity attack');
  assert.ok(dis.events.some(e => e.kind === 'note' && /Disengages/.test(e.text)));
  assert.equal(opp(dis.events), 0);
});
test('the new Setup switches exist and are on by default', () => {
  for (const k of ['aiUseReactions', 'aiValueSneak', 'aiUseExtraAction', 'aiUseBonusMove']) assert.equal(DEFAULT_RULES[k], true, k);
});
