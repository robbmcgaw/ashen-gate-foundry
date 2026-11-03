import test from 'node:test';
import assert from 'node:assert/strict';
import {combinations, expandMultiattack, validMultiattack, MAX_VARIANTS} from '../scripts/multiattack.mjs';
import {expectedDamage, bestVariant, evaluate} from '../scripts/ai.mjs';
import {readActions, legendaryResistance, createFoundryWorld} from '../scripts/foundry-world.mjs';
import {openGrid} from '../scripts/grid.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {creature, bite, claw, sword, bow, breath} from './fake-world.mjs';

test('any-combination entries expand to every combination, pure choices first, deduplicated', () => {
  const c = combinations([sword, bow], 2);
  assert.equal(c.length, 3);
  assert.deepEqual(c[0].map(x => [x.option.key, x.count]), [['sword', 2]]);
  assert.deepEqual(c[1].map(x => [x.option.key, x.count]), [['bow', 2]]);
  assert.equal(combinations([sword, bow, bite, claw], 3).length, 20, 'C(6,3)');
  assert.equal(combinations([sword, bow, bite, claw, {...sword, key: 'a'}, {...bow, key: 'b'}], 6).length, 32, 'capped');
});

test('expandMultiattack: named, any, wildcard; unknown names are reported; variants are capped', () => {
  const singles = [sword, bow, bite, claw];
  const r = expandMultiattack({options: [[{any: ['Shortsword', 'shortbow'], count: 2}], [{attack: 'Bite', count: 1}, {any: ['Claw', 'Tail'], count: 2}]]}, singles);
  assert.equal(r.variants.length, 4);
  assert.deepEqual(r.missing, ['Tail']);
  assert.equal(expandMultiattack({options: [[{any: '*', count: 2}]]}, singles).variants.length, 10);
  assert.equal(expandMultiattack({options: [[{attack: 'Nope', count: 1}]]}, singles).variants.length, 0);
  const many = Array.from({length: 6}, (_, i) => ({...sword, key: `k${i}`, name: `W${i}`, avg: i}));
  assert.ok(expandMultiattack({options: [[{any: '*', count: 4}, {any: '*', count: 4}]]}, many).variants.length <= MAX_VARIANTS);
});

test('validation of the public flag format', () => {
  assert.equal(validMultiattack({options: [[{any: '*', count: 2}]]}), true);
  assert.equal(validMultiattack({options: [[{any: [], count: 2}]]}), false);
  assert.equal(validMultiattack({options: [[{any: ['A'], attack: 'B', count: 2}]]}), true);
  assert.equal(validMultiattack({options: [[{count: 2}]]}), false);
  assert.equal(validMultiattack({options: [[{attack: 'A', count: 7}]]}), false);
});

test('the best combination is chosen by expected damage and many combinations stay fast', () => {
  const singles = [{...sword, avg: 10}, {...bow, avg: 4}];
  const { variants } = expandMultiattack({options: [[{any: ['Shortsword', 'Shortbow'], count: 3}]]}, singles);
  const multi = {kind: 'multi', name: 'Multiattack', variants};
  const v = bestVariant(multi, {ac: 12});
  assert.deepEqual(v.map(x => [x.option.key, x.count]), [['sword', 3]]);
  const big = Array.from({length: 6}, (_, i) => ({...sword, key: `k${i}`, name: `W${i}`, avg: i + 1}));
  const m2 = {kind: 'multi', name: 'M', variants: expandMultiattack({options: [[{any: '*', count: 3}, {any: '*', count: 3}]]}, big).variants};
  const t0 = performance.now();
  for (let i = 0; i < 500; i++) expectedDamage(m2, {ac: 14});
  assert.ok(performance.now() - t0 < 1000, `500 evaluations of ${m2.variants.length} variants took ${Math.round(performance.now() - t0)} ms`);
});

test('readActions finds Multiattack by its identifier too, and Extra Attack with the wildcard flag', () => {
  globalThis.Roll = class { constructor(f) { this.f = f; } evaluateSync({maximize}) { return {total: maximize ? 10 : 4}; } };
  const atk = (id, name) => ({id, name, type: 'weapon', system: {equipped: true, activities: new Map([['a', {id: 'a', type: 'attack', activation: {type: 'action'}, actionType: 'mwak', labels: {modifier: '5'}, damage: {parts: [{custom: {enabled: true, formula: '1d8'}}]}, range: {value: 5, units: 'ft'}, getRollData: () => ({})}]])}});
  const extra = {id: 'x', name: 'Extra Attack', type: 'feat', system: {identifier: 'extra-attack', activities: new Map()}, flags: {'ashen-gate-battle-sim': {multiattack: {options: [[{any: '*', count: 2}]]}}}};
  const r = readActions({items: [atk('1', 'Longsword'), atk('2', 'Handaxe'), extra], system: {spells: {}}, getRollData: () => ({})});
  const m = r.options.find(o => o.kind === 'multi');
  assert.equal(m.variants.length, 3);
  const noFlag = {...extra, flags: {}, name: 'Whatever', system: {identifier: 'multiattack', activities: new Map()}};
  assert.match(readActions({items: [atk('1', 'Longsword'), noFlag], system: {spells: {}}, getRollData: () => ({})}).skipped[0].reason, /Needs Multiattack data: it has no flags\.ashen-gate-battle-sim\.multiattack/);
});

const view = (list, ff) => ({cellFt: 5, creatures: list, grid: openGrid(), lastTargets: new Map(), reachFor: () => new Map(), friendlyFire: ff});
test('friendly fire threshold: an area that catches an ally must beat the best ally-free area by the margin', () => {
  const me = creature('m', 'Me', 'a', {i: 5, j: 0}, {options: [breath]});
  const mk = (id, i, j, side = 'b') => creature(id, id, side, {i, j}, {saves: {con: 0}, hp: 200, maxHp: 200});
  // a lone enemy far to the north is an ally-free area worth ~1 enemy; the cluster to the east catches an ally too
  const north = mk('n', 0, 1), e1 = mk('e1', 5, 4), e2 = mk('e2', 5, 5), e3 = mk('e3', 4, 4), ally = mk('al', 5, 2, 'a');
  const list = [me, north, e1, e2, e3, ally];
  const strict = evaluate(me, breath, e2, view(list, {avoid: true, weight: 1, margin: 400}));
  assert.equal(strict, null, 'with a huge margin the ally-catching cluster is refused');
  const fine = evaluate(me, breath, e2, view(list, {avoid: true, weight: 1, margin: 0}));
  assert.ok(fine && fine.placement.targets.some(t => t.id === 'al'));
  const heavy = evaluate(me, breath, e2, view(list, {avoid: true, weight: 10, margin: 0}));
  assert.equal(heavy, null, 'a big ally weight makes it not worth it');
  const off = evaluate(me, breath, e2, view(list, {avoid: false, weight: 10, margin: 400}));
  assert.ok(off, 'toggle off ignores allies entirely');
});

test('rules are validated: weight, margin and the Legendary Resistance toggle', () => {
  const r = normalizeSetup({rules: {allyWeight: '2.5', allyMargin: 'x', legendaryResistance: false}}, []).rules;
  assert.equal(r.allyWeight, 2.5); assert.equal(r.allyMargin, 20); assert.equal(r.legendaryResistance, false);
  assert.equal(normalizeSetup({rules: {allyWeight: 99}}, []).rules.allyWeight, 5);
});

test('Legendary Resistance comes from dnd5e legres or a limited-use feature, and is spent on a failed save', async () => {
  const updates = [];
  const withField = {system: {resources: {legres: {max: 3, spent: 1, value: 2}}}, update: async u => updates.push(u), items: []};
  const lr = legendaryResistance(withField);
  assert.equal(lr.left, 2); await lr.spend();
  assert.deepEqual(updates[0], {'system.resources.legres.spent': 2});
  const item = {name: 'Legendary Resistance (3/Day)', system: {uses: {max: 3, spent: 0, value: 3}}, update: async u => updates.push(u)};
  const viaItem = legendaryResistance({system: {}, items: [item]});
  assert.equal(viaItem.left, 3); await viaItem.spend();
  assert.deepEqual(updates[1], {'system.uses.spent': 1});
  assert.equal(legendaryResistance({system: {resources: {legres: {max: 0}}}, items: []}), null);

  // in a save: the failed save becomes a success, takes no damage with onSave none, and one resistance is used
  let spent = 0;
  const mkA = (id, hp, extra = {}) => ({id, name: id, system: {attributes: {hp: {value: hp, max: hp, temp: 0}, ac: {value: 12}, movement: {speeds: {walk: 30}}}, abilities: {}, ...extra}, items: new Map(), statuses: new Set(),
    async applyDamage(d, o) { this.hit = (this.hit ?? 0) + 1; }, async rollSavingThrow() { return [{total: 3}]; }, async toggleStatusEffect() {}, async update() { spent++; }});
  const boss = mkA('boss', 100, {resources: {legres: {max: 2, spent: 0, value: 2}}}), cas = mkA('cas', 30);
  const activity = {id: 'a1', async use() { return {ok: true}; }, async rollDamage() { return [{total: 20, options: {type: 'fire'}}]; }, damage: {parts: [1]}};
  cas.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const td = (id, a) => ({id, name: id, actor: a, x: 0, y: 0, width: 1, height: 1, actorLink: false});
  const toks = new Map([['cas', td('cas', cas)], ['boss', td('boss', boss)]]);
  const scene = {id: 'S', tokens: toks, grid: {distance: 5, getOffset: () => ({i: 0, j: 0}), getTopLeftPoint: () => ({x: 0, y: 0}), getCenterPoint: () => ({x: 0, y: 0})}};
  const parts = [{tokenId: 'cas', side: 'a', params: {}}, {tokenId: 'boss', side: 'b', params: {}}];
  const opt = {itemId: 'i1', activityId: 'a1', kind: 'save', key: 'k', saveAbility: 'dex', saveDc: 15, onSave: 'none', avg: 20};
  const on = createFoundryWorld({scene, parts, rules: {legendaryResistance: true}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
  const res = await on.perform('cas', opt, 'boss', {targetIds: ['boss']});
  assert.equal(res.entries[0].details.success, true);
  assert.equal(res.entries[0].details.legendary.left, 1);
  assert.equal(res.entries[0].details.damage, 0);
  assert.equal(spent, 1);
  const off = createFoundryWorld({scene, parts, rules: {legendaryResistance: false}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
  const res2 = await off.perform('cas', opt, 'boss', {targetIds: ['boss']});
  assert.equal(res2.entries[0].details.success, false);
  assert.equal(spent, 1, 'toggle off: nothing spent');
});
