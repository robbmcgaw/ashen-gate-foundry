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

test('0.50.2: dnd5e keyLabel is asked once per tool per pass; toolKeys sorts by name; a new pass asks again', async () => {
  const {toolLabel, toolKeys} = await import('../scripts/checks.mjs');
  const calls = new Map();
  globalThis.dnd5e = {documents: {Trait: {keyLabel: (k) => { calls.set(k, (calls.get(k) ?? 0) + 1); return `[TEST] ${k === 'smith' ? 'Anvil' : 'Zz ' + k}`; }}}};
  globalThis.CONFIG = {DND5E: {tools: {smith: {}, alchemist: {}, herb: {}}}};
  try {
    await Promise.resolve();
    for (let i = 0; i < 50; i++) { toolKeys(); toolLabel('smith'); toolLabel('herb'); }
    assert.ok([...calls.values()].every(n => n === 1), JSON.stringify(Object.fromEntries(calls)));
    assert.equal(toolKeys()[0], 'smith', 'sorted by the shown name');
    assert.equal(toolLabel('smith'), '[TEST] Anvil');
    await Promise.resolve();
    toolLabel('smith');
    assert.equal(calls.get('smith'), 2, 'the next pass reads the name again');
  } finally { delete globalThis.dnd5e; delete globalThis.CONFIG; }
});
