// 0.47.2: "Alchemy: Profession" reads "Alchemy". Mocked logic only, not the live Forge UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {stripProfessionSuffix as s} from '../scripts/checks.mjs';

test('all four separators, any case, optional spaces',()=>{
  for(const sep of [' — ',' – ',' - ',': ',':',' : '])assert.equal(s(`Alchemy${sep}Profession`),'Alchemy',JSON.stringify(sep));
  assert.equal(s('Alchemy: PROFESSION'),'Alchemy');
  assert.equal(s('[TEST] Alchemy: profession'),'[TEST] Alchemy');
});
test('names without the suffix are unchanged; hyphenated names keep the hyphen',()=>{
  for(const n of ['Cooking','Bee-keeping','Profession: Alchemy','Alchemy: Profession Basics'])assert.equal(s(n),n);
  assert.equal(s('Wood-carving: Profession'),'Wood-carving');
  assert.equal(s(undefined),'');
  assert.equal(s(': Profession'),': Profession');
});
