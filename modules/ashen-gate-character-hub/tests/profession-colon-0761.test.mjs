/** 0.76.1: "Alchemy: Profession" reads "Alchemy". Mocked logic only, not the live Forge UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {displayProfessionName as dn, professionRow} from '../scripts/profession-name.mjs';

test('all four separators are stripped', () => {
  for (const sep of [' — ', ' – ', ' - ', ': ']) assert.equal(dn(`Alchemy${sep}Profession`), 'Alchemy', JSON.stringify(sep));
  assert.equal(dn('Alchemy:Profession'), 'Alchemy');
  assert.equal(dn('Alchemy : Profession  '), 'Alchemy');
});
test('case-insensitive, [TEST] tag kept', () => {
  assert.equal(dn('Alchemy: PROFESSION'), 'Alchemy');
  assert.equal(dn('Alchemy: profession'), 'Alchemy');
  assert.equal(dn('[TEST] Artistry: Profession'), '[TEST] Artistry');
});
test('names without the suffix are unchanged', () => {
  for (const n of ['Cooking', 'Alchemy', 'Bee-keeping', 'Hunting & Skinning', 'Professional Guide', 'Profession: Alchemy', 'Self-Profession Rites']) assert.equal(dn(n), n);
  assert.equal(dn('Alchemy: Profession Basics'), 'Alchemy: Profession Basics');
});
test('hyphenated profession names keep their hyphen', () => {
  assert.equal(dn('Wood-carving: Profession'), 'Wood-carving');
  assert.equal(dn('Wood-carving - Profession'), 'Wood-carving');
});
test('never reduced to nothing', () => {
  assert.equal(dn(': Profession'), ': Profession');
  assert.equal(dn('Profession'), 'Profession');
});
test('professionRow keeps the full name for search', () => {
  const r = professionRow({id: 'x', name: 'Alchemy: Profession'}, {section: 'profession'});
  assert.equal(r.name, 'Alchemy'); assert.equal(r.fullName, 'Alchemy: Profession');
});
