import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMultiattack, addFlags, addHealActivities} from '../../../scripts/battle-sim-multiattack-flags.mjs';

test('plain multiattack sentences become structured data; anything else is left for hand-writing', () => {
  assert.deepEqual(parseMultiattack('<p>The brood mother makes two Bite attacks.</p>'), {options: [[{attack: 'Bite', count: 2}]]});
  assert.deepEqual(parseMultiattack('The delver makes one Bite attack and two Claw attacks.'), {options: [[{attack: 'Bite', count: 1}, {attack: 'Claw', count: 2}]]});
  assert.deepEqual(parseMultiattack('The strangler makes two Thorn Tendril attacks, or one Thorn Tendril and one Crushing Core attack.'),
    {options: [[{attack: 'Thorn Tendril', count: 2}], [{attack: 'Thorn Tendril', count: 1}, {attack: 'Crushing Core', count: 1}]]});
  assert.equal(parseMultiattack('The creature can use its Spit in place of one attack.'), null);
  assert.equal(parseMultiattack(''), null);
});
test('addFlags writes the flag on the feature, skips ones already done, lists the rest', () => {
  const pack = {records: [{type: 'npc', name: '[TEST] Beast', items: [{name: 'Multiattack', system: {description: {value: '<p>The beast makes two Bite attacks.</p>'}}}, {name: 'Bite'}]},
    {type: 'npc', name: '[TEST] Odd', items: [{name: 'Multiattack', system: {description: {value: 'Uses its Stare whenever it likes.'}}}]},
    {type: 'npc', name: '[TEST] Done', items: [{name: 'Multiattack', flags: {'ashen-gate-battle-sim': {multiattack: {options: [[{attack: 'X', count: 1}]]}}}, system: {description: {value: 'The x makes two X attacks.'}}}]}]};
  const r = addFlags(pack);
  assert.equal(r.done.length, 1); assert.equal(r.manual.length, 1);
  assert.deepEqual(pack.records[0].items[0].flags['ashen-gate-battle-sim'].multiattack.options, [[{attack: 'Bite', count: 2}]]);
  assert.match(r.manual[0], /\[TEST\] Odd: Multiattack/);
});

test('"X or Y" and "using X or Y in any combination" become any-combination entries', () => {
  assert.deepEqual(parseMultiattack('The veteran makes two Greatsword or Heavy Crossbow attacks.'), {options: [[{any: ['Greatsword', 'Heavy Crossbow'], count: 2}]]});
  assert.deepEqual(parseMultiattack('Dorran makes two attacks, using Greatclub or Javelin in any combination.'), {options: [[{any: ['Greatclub', 'Javelin'], count: 2}]]});
  assert.deepEqual(parseMultiattack('Ikki makes two attacks, using Dagger and Light Crossbow in any combination.'), {options: [[{any: ['Dagger', 'Light Crossbow'], count: 2}]]});
  assert.deepEqual(parseMultiattack('Tessa makes three attacks, using Vine Staff, Verdant Wisp or Thorn in any combination.'), {options: [[{any: ['Vine Staff', 'Verdant Wisp', 'Thorn'], count: 3}]]});
});
test('Second Wind style utilities become Heal activities with the formula from their sentence', () => {
  const pack = {records: [{type: 'npc', name: '[TEST] Dorran', items: [{name: 'Second Wind (1/Short Rest)', system: {description: {value: '<p>Dorran regains 8 (1d10 + 3) Hit Points.</p>'}, activities: {utility: {type: 'utility', activation: {type: 'bonus'}, consumption: {targets: [{type: 'itemUses'}]}}}}}, {name: 'Parry', system: {description: {value: 'Adds 2 to AC.'}, activities: {u: {type: 'utility'}}}}]}]};
  const done = addHealActivities(pack);
  assert.equal(done.length, 1);
  const act = pack.records[0].items[0].system.activities.utility;
  assert.equal(act.type, 'heal'); assert.equal(act.healing.custom.formula, '1d10 + 3'); assert.equal(act.activation.type, 'bonus'); assert.equal(act.consumption.targets.length, 1);
  assert.equal(pack.records[0].items[1].system.activities.u.type, 'utility');
});
