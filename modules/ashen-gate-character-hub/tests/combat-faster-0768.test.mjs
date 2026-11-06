/** 0.76.8 Faster Combat: combatData gives exactly the weapons, groups and rows it gave before (same items, order, ties and fields); each item's row is only
 *  built once per call. Mocked Foundry globals and synthetic [TEST] data; proves the logic, not the live sheet or its timing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor} from './foundry-mock.mjs';
import {combatData, itemRow, combatCategory, activitiesOf} from '../scripts/items.mjs';

const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const bySortThenName = (a, b) => (num(a.sort) - num(b.sort)) || String(a.name).localeCompare(String(b.name));
const ACTIVATION_GROUPS = [['action', 'Actions'], ['bonus', 'Bonus Actions'], ['reaction', 'Reactions']];
/** combatData as it was before 0.76.8: one filter per group, a row built for every list the item sits in. */
function referenceCombatData(actor) {
  const items = [...(actor.items ?? [])].sort(bySortThenName);
  const row = i => ({...itemRow(i), category: combatCategory(i)});
  const weapons = items.filter(i => i.type === 'weapon').map(row).sort((a, b) => Number(b.equipped) - Number(a.equipped));
  const usable = items.filter(i => i.type !== 'weapon' && i.type !== 'spell' && activitiesOf(i).length);
  const groupOf = i => activitiesOf(i)[0]?.activation?.type;
  const groups = ACTIVATION_GROUPS.map(([key, label]) => ({key, label, items: usable.filter(i => groupOf(i) === key).map(row)}));
  groups.push({key: 'other', label: 'Other', items: usable.filter(i => !ACTIVATION_GROUPS.some(([k]) => k === groupOf(i))).map(row)});
  return {weapons, groups: groups.filter(g => g.items.length), rows: [...weapons, ...usable.map(row)]};
}

const act = (...types) => types.map(type => ({activation: {type}}));
/** Ties on sort and on name, equipped and unequipped weapons, every activation type, an item with an empty activity list, a Map of activities, no activation. */
const ITEMS = () => [
  {id: 'w1', name: '[TEST] Axe', type: 'weapon', sort: 2, system: {quantity: 1, equipped: false, activities: act('action')}},
  {id: 'w2', name: '[TEST] Axe', type: 'weapon', sort: 2, system: {quantity: 1, equipped: true, activities: act('action')}},
  {id: 'w3', name: '[TEST] Bow', type: 'weapon', sort: 1, system: {quantity: 1, equipped: true, activities: act('action')}},
  {id: 'w4', name: '[TEST] Club', type: 'weapon', sort: 1, system: {quantity: 1, equipped: false}},
  {id: 'f1', name: '[TEST] Second Wind', type: 'feat', sort: 5, system: {type: {value: 'class'}, activities: act('bonus'), uses: {max: 1, spent: 0, value: 1}}},
  {id: 'f2', name: '[TEST] Shield Wall', type: 'feat', sort: 5, system: {type: {value: 'class'}, activities: act('reaction')}},
  {id: 'f3', name: '[TEST] Aura', type: 'feat', sort: 0, system: {type: {value: 'class'}, activities: act('special', 'action')}},
  {id: 'f4', name: '[TEST] Lair Action', type: 'feat', sort: 0, system: {type: {value: 'class'}, activities: act('lair')}},
  {id: 'f5', name: '[TEST] Plain Trait', type: 'feat', sort: 0, system: {type: {value: 'class'}, activities: [{}]}},
  {id: 'f6', name: '[TEST] No Activities', type: 'feat', sort: 0, system: {type: {value: 'class'}, activities: []}},
  {id: 'f7', name: '[TEST] Collection', type: 'feat', sort: 3, system: {type: {value: 'class'}, activities: new Map([['a', {activation: {type: 'bonus'}}]])}},
  {id: 'c1', name: '[TEST] Potion', type: 'consumable', sort: 0, system: {quantity: 3, activities: act('bonus'), uses: {max: 1, spent: 0, value: 1}}},
  {id: 'c2', name: '[TEST] Potion', type: 'consumable', sort: 0, system: {quantity: 1, activities: act('bonus')}},
  {id: 's1', name: '[TEST] Fire Bolt', type: 'spell', sort: 0, system: {level: 0, activities: act('action')}},
  {id: 'e1', name: '[TEST] Mail', type: 'equipment', sort: 0, system: {quantity: 1, equipped: true}},
  {id: 'e2', name: '[TEST] Rod', type: 'equipment', sort: 0, system: {quantity: 1, equipped: false, activities: act('action')}},
];
const strip = d => JSON.parse(JSON.stringify(d));

test('combatData returns the same weapons, groups and rows as before, in the same order', () => {
  installGlobals();
  for (const items of [ITEMS(), ITEMS().reverse(), ITEMS().filter((_, i) => i % 2), [], ITEMS().filter(i => i.type === 'weapon')]) {
    const actor = makeActor({items});
    assert.deepEqual(strip(combatData(actor)), strip(referenceCombatData(actor)));
  }
  const d = combatData(makeActor({items: ITEMS()}));
  assert.deepEqual(d.weapons.map(w => w.id), ['w3', 'w2', 'w4', 'w1'], 'sort then name, then equipped first; ties keep their order');
  assert.deepEqual(d.groups.map(g => [g.key, g.items.map(i => i.id)]), [
    ['action', ['e2']], ['bonus', ['c1', 'c2', 'f7', 'f1']], ['reaction', ['f2']], ['other', ['f3', 'f4', 'f5']]]);
  assert.deepEqual(d.rows.slice(4).map(r => r.id), ['f3', 'f4', 'f5', 'c1', 'c2', 'e2', 'f7', 'f1', 'f2'], 'rows keep the sort-then-name order of the items');
  assert.equal(d.rows.length, 4 + 9, 'weapons, then every other usable item once');
});

test('an item sits in one group and one row with the same values', () => {
  installGlobals();
  const d = combatData(makeActor({items: ITEMS()}));
  const groupItems = d.groups.flatMap(g => g.items), usable = d.rows.filter(r => r.type !== 'weapon');
  assert.deepEqual(groupItems.map(i => i.id).sort(), usable.map(r => r.id).sort());
  for (const r of usable) assert.deepEqual(groupItems.find(i => i.id === r.id), r);
  assert.ok(d.rows.every(r => typeof r.category === 'string' && r.category));
});
