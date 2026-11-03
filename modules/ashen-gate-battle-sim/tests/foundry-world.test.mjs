import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOption, readActions, averageOf, affordable, createFoundryWorld} from '../scripts/foundry-world.mjs';

class FakeRoll {
  constructor(f) { this.f = f; }
  evaluateSync({minimize, maximize}) { const m = /^(\d+)d(\d+)(?:\s*\+\s*(\d+))?$/.exec(this.f); if (!m) throw new Error('bad'); const n = +m[1], d = +m[2], b = +(m[3] ?? 0); return {total: (maximize ? n * d : n) + b}; }
}
const A = (over = {}) => ({id: 'a1', type: 'attack', activation: {type: 'action'}, actionType: 'mwak', labels: {modifier: '+5'}, damage: {parts: [{number: 1, denomination: 6, bonus: '3'}], onSave: 'none'}, range: {}, getRollData: () => ({}), ...over});
const item = (o = {}) => ({id: 'i1', name: '[TEST] Shortsword', type: 'weapon', system: {equipped: true, range: {value: null, reach: 5, units: 'ft'}, level: 0}, ...o});
const actor = (items = []) => ({items, system: {spells: {}}, getRollData: () => ({})});

test('average damage from min and max', () => assert.equal(averageOf('1d6 + 3', {}, FakeRoll), 6.5));
globalThis.Roll = FakeRoll;

test('a melee weapon attack becomes an option with the system to-hit', () => {
  const { option } = buildOption(actor(), item(), A());
  assert.equal(option.kind, 'attack'); assert.equal(option.melee, true); assert.equal(option.toHit, 5); assert.equal(option.avg, 6.5); assert.equal(option.reach, 5);
});
test('unsupported activities and non-action timing are skipped with a reason', () => {
  assert.match(buildOption(actor(), item(), A({type: 'summon'})).skip, /Summoning/);
  assert.match(buildOption(actor(), item(), A({activation: {type: 'reaction'}})).skip, /Reactions other than opportunity attacks/);
  assert.match(buildOption(actor(), item(), A({damage: {parts: [{custom: {enabled: true, formula: 'nonsense'}}]}})).skip, /could not be read/);
});
test('readActions lists usable options, skipped notes, Multiattack and leaves unequipped weapons out', () => {
  const sword = item({system: {equipped: true, range: {}, level: 0}, system2: 0});
  sword.system.activities = new Map([['a1', A()]]);
  const multi = item({id: 'i2', name: 'Multiattack', type: 'feat'}); multi.system.activities = new Map();
  const bag = item({id: 'i3', name: 'Spare', system: {equipped: false}}); bag.system.activities = new Map([['a1', A()]]);
  const web = item({id: 'i4', name: 'Odd Feature', type: 'feat'}); web.system.activities = new Map([['u1', A({id: 'u1', type: 'utility'})]]);
  const r = readActions(actor([sword, multi, bag, web]));
  assert.equal(r.options.length, 1);
  assert.deepEqual(r.skipped.map(s => s.name).sort(), ['Multiattack', 'Odd Feature']);
});
test('affordable checks spell slots and uses', () => {
  const sp = item({type: 'spell', system: {level: 1, method: 'spell'}});
  const act = A({requiresSpellSlot: true});
  assert.equal(affordable({system: {spells: {spell1: {value: 0}}}}, sp, act), false);
  assert.equal(affordable({system: {spells: {spell1: {value: 2}}}}, sp, act), true);
  assert.equal(affordable({system: {spells: {}}}, item({system: {uses: {max: 3, value: 0}}}), A()), false);
});

function setupWorld({chatCards = false} = {}) {
  const calls = [];
  const mk = (id, hp, ac = 12) => { const a = {system: {attributes: {hp: {value: hp, max: hp, temp: 0}, ac: {value: ac}}, abilities: {}}, items: new Map(), statuses: new Set(), async applyDamage(d, o) { calls.push(['applyDamage', id, d, o]); const dmg = d.reduce((n, x) => n + x.value, 0) * (o.multiplier ?? 1); a.system.attributes.hp.value = Math.max(0, a.system.attributes.hp.value - dmg); }, async toggleStatusEffect(s) { calls.push(['status', id, s]); a.statuses.add(s); }, name: id, rollDeathSave: null}; return a; };
  const attacker = mk('att', 20), victim = mk('vic', 5);
  const roll = (total, extra = {}) => Object.assign([{total, options: {type: 'slashing'}, isCritical: false, isFumble: false, ...extra}], {});
  const activity = {
    id: 'a1', async use(u, d, m) { calls.push(['use', u, d, m]); return {ok: true}; },
    async rollAttack(c, d, m) { calls.push(['rollAttack', c, d, m]); return roll(17); },
    async rollDamage(c, d, m) { calls.push(['rollDamage', c, d, m]); return roll(8); }, damage: {parts: [1]}
  };
  attacker.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const tokens = new Map([['att', {id: 'att', name: 'att', actor: attacker, x: 0, y: 0, width: 1, height: 1}], ['vic', {id: 'vic', name: 'vic', actor: victim, object: {setTarget: (...a) => calls.push(['target', ...a])}, x: 100, y: 0, width: 1, height: 1}]]);
  tokens.get('vic').actor.system.attributes.death = null;
  const scene = {id: 'S', tokens: Object.assign(new Map(tokens), {}), grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'att', side: 'a', params: {}}, {tokenId: 'vic', side: 'b', params: {}}], rules: {chatCards}, env: {CONFIG: {DND5E: {healingTypes: {healing: 1}}}}});
  return {world, calls, victim, attacker};
}
const opt = {itemId: 'i1', activityId: 'a1', kind: 'attack', key: 'i1.a1', avg: 5};

test('perform: dialogs bypassed, panel marker passed, damage lands on the target only, dead marked', async () => {
  const {world, calls, victim} = setupWorld();
  const res = await world.perform('att', opt, 'vic');
  assert.equal(res.ok, true);
  assert.equal(res.type, 'attack');
  assert.equal(res.details.hit, true);
  const use = calls.find(c => c[0] === 'use');
  assert.deepEqual(use[2], {configure: false});
  assert.equal(use[1].subsequentActions, false);
  assert.equal(use[1].agPanel, 'battle-sim');
  assert.equal(use[3].create, false);
  for (const name of ['rollAttack', 'rollDamage']) {
    const c = calls.find(x => x[0] === name);
    assert.deepEqual(c[2], {configure: false}); assert.equal(c[1].agPanel, 'battle-sim'); assert.equal(c[3].create, false);
  }
  assert.ok(calls.some(c => c[0] === 'applyDamage' && c[1] === 'vic'));
  assert.ok(!calls.some(c => c[0] === 'applyDamage' && c[1] === 'att'));
  assert.equal(victim.system.attributes.hp.value, 0);
  assert.ok(calls.some(c => c[0] === 'status' && c[2] === 'dead'));
  assert.equal(res.targetHp.before, 5); assert.equal(res.targetHp.after, 0);
});
test('perform with chat cards on asks dnd5e to create messages', async () => {
  const on = setupWorld({chatCards: true});
  await on.world.perform('att', opt, 'vic');
  assert.equal(on.calls.find(c => c[0] === 'use')[3].create, true);
});
test('a missed attack changes nothing', async () => {
  const {world, calls, victim} = setupWorld();
  // make the roll miss by raising the victim AC
  victim.system.attributes.ac.value = 30;
  const res = await world.perform('att', opt, 'vic');
  assert.equal(res.details.hit, false);
  assert.ok(!calls.some(c => c[0] === 'applyDamage'));
  assert.equal(victim.system.attributes.hp.value, 5);
});

test('targets are not touched unless chat cards are on (dnd5e takes the AC from the roll config)', async () => {
  const off = setupWorld();
  await off.world.perform('att', opt, 'vic');
  assert.ok(!off.calls.some(c => c[0] === 'target'), 'no setTarget with cards off');
  assert.equal(off.calls.find(c => c[0] === 'rollAttack')[1].target, 12, 'the AC is passed explicitly');
  const on = setupWorld({chatCards: true});
  await on.world.perform('att', opt, 'vic');
  assert.ok(on.calls.some(c => c[0] === 'target'));
});

test('stabilize: a Medicine check at DC 10 or more sets three death save successes on the target only', async () => {
  for (const [total, ok] of [[12, true], [7, false]]) {
    const {world, calls, victim, attacker} = setupWorld();
    victim.system.attributes.hp.value = 0;
    victim.system.attributes.death = {success: 0, failure: 1};
    victim.update = async d => { calls.push(['update', 'vic', d]); };
    attacker.rollSkill = async (c, d, m) => { calls.push(['rollSkill', c, d, m]); return [{total}]; };
    const res = await world.perform('att', {kind: 'stabilize', key: 'stabilize', name: 'Stabilize'}, 'vic');
    assert.equal(res.ok, true); assert.equal(res.type, 'stabilize');
    assert.deepEqual([res.details.total, res.details.dc, res.details.success], [total, 10, ok]);
    const roll = calls.find(c => c[0] === 'rollSkill');
    assert.equal(roll[1].skill, 'med'); assert.equal(roll[1].agPanel, 'battle-sim');
    assert.deepEqual(roll[2], {configure: false}); assert.equal(roll[3].create, false);
    const upd = calls.filter(c => c[0] === 'update');
    assert.equal(upd.length, ok ? 1 : 0);
    if (ok) assert.deepEqual(upd[0][2], {'system.attributes.death.success': 3});
  }
});
