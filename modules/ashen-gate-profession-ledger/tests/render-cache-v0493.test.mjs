import test from 'node:test';
import assert from 'node:assert/strict';
import {heldTool,looseToolName} from '../scripts/checks.mjs';
// 0.49.3: heldTool remembers its answers for one synchronous pass only, so a tool gained or used up is seen on the next render.
const tool=(id,name,base)=>({id,name,type:'tool',system:{quantity:1,type:{value:'art',baseItem:base}}});
test('a carried tool is found; the answer is remembered within the pass and dropped after it', async () => {
  const items=[tool('t1','[TEST] Smith\'s Tools','smith')];
  const actor={id:'a',items};
  assert.equal(heldTool(actor,{key:'smith'})?.id,'t1');
  assert.equal(heldTool(actor,{key:'alchemist'}),null);
  items.push(tool('t2','[TEST] Alchemist\'s Supplies','alchemist'));
  assert.equal(heldTool(actor,{key:'alchemist'}),null,'same pass: the earlier answer stands');
  await Promise.resolve();
  assert.equal(heldTool(actor,{key:'alchemist'})?.id,'t2','next pass: the new tool is seen');
  items.length=0;await Promise.resolve();
  assert.equal(heldTool(actor,{key:'smith'}),null,'a tool used up is gone on the next pass');
});
test('loose tool names are unchanged by the cache', () => {
  assert.equal(looseToolName('Cartographer’s Tools (XGE)'),looseToolName('cartographers-tool'));
  assert.equal(looseToolName('Cartographer’s Tools (XGE)'),looseToolName('Cartographer’s Tools (XGE)'));
});
