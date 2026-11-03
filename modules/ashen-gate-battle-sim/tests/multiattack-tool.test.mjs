import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMultiattack, addFlags} from '../../../scripts/battle-sim-multiattack-flags.mjs';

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
