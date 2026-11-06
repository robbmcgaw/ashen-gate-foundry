// The one-pass Item lookup must answer exactly as worldItemById does, for every kind of Item a world can hold. Mocked Foundry: logic only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {worldItemById} from '../scripts/ag-item-drop.mjs';
import {worldItemLookup} from '../scripts/world-items.mjs';

const doc=(id,sourceId,extra={},lifecycle)=>({id,name:`[TEST] ${id}`,flags:sourceId===undefined?{}:{'ashen-gate-manager':{source:{sourceId,...extra},...(lifecycle?{lifecycle}:{})}}});
test('worldItemLookup answers as worldItemById does',()=>{
  const items=[
    doc('a','ITEM-ONE',{status:'approved'}),doc('b','ITEM-TWO',{status:'approved'}),doc('c','ITEM-TWO',{status:'approved'}),
    doc('d','ITEM-OLD',{status:'retired'}),doc('e','ITEM-SUP',{status:'superseded'}),doc('f','ITEM-ARCH',{status:'approved'},{archived:true}),
    doc('g','ITEM-MIX',{status:'retired'}),doc('h','ITEM-MIX',{status:'approved'}),
    doc('i','ITEM-DRAFT',{status:'draft'}),doc('j','ITEM-NOSTATUS'),doc('k',undefined),doc('l','not-an-id',{}),doc('m',42),
    {id:'n',name:'[TEST] no flags'},doc('o','MAT-ROPE',{status:'approved'},{archived:false})
  ];
  globalThis.game={items:{contents:items}};
  const find=worldItemLookup();
  for(const id of ['ITEM-ONE','ITEM-TWO','ITEM-OLD','ITEM-SUP','ITEM-ARCH','ITEM-MIX','ITEM-DRAFT','ITEM-NOSTATUS','MAT-ROPE','ITEM-MISSING','not-an-id','',null,undefined,42,'ITEM-','item-one'])
    assert.equal(find(id),worldItemById(id)??null,String(id));
  assert.equal(find('ITEM-MIX').id,'h','one active of two is the answer');
  assert.equal(find('ITEM-TWO'),null,'two bound Items is no answer');
});
test('worldItemLookup reads the Items once, on the first lookup, and not at all for an invalid id',()=>{
  let reads=0;const items=[doc('a','ITEM-ONE',{status:'approved'})];
  const find=worldItemLookup(()=>{reads++;return items;});
  assert.equal(find('nope'),null);assert.equal(reads,0);
  for(let i=0;i<50;i++)find('ITEM-ONE');
  assert.equal(reads,1);
});
