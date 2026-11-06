// 0.48.4: a recipe's output_quantity is honored end to end (mocked Foundry data only, no live UI).
import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCraft} from '../scripts/crafting.mjs';
import {normalizeRecipe,outputQuantityOf} from '../scripts/core.mjs';

const leaf=(qty,id='leaf',actor='a')=>({id,name:'[TEST] Leaf',type:'loot',system:{quantity:qty},flags:{'ashen-gate-manager':{source:{sourceId:'MAT-TEST-LEAF',entityType:'Material'}}},toObject(){return {_id:this.id,name:this.name,type:this.type,system:structuredClone(this.system),flags:structuredClone(this.flags)};}});
const actorOf=(id,name,items,currency={pp:0,gp:50,ep:0,sp:0,cp:0},{failCreate=false,failUpdateResult=false}={})=>{
  const inv=[...items];inv.get=i=>inv.find(x=>x.id===i);
  const a={id,name,system:{currency:{...currency}},items:inv,
    update:async u=>{for(const [k,v] of Object.entries(u)){const p=k.split('.');let o=a;while(p.length>1)o=o[p.shift()];o[p[0]]=v;}},
    updateEmbeddedDocuments:async(t,ups)=>{for(const u of ups){const it=inv.get(u._id);if(failUpdateResult&&it.flags?.['ashen-gate-profession-ledger']?.sourceId)throw Error('disk full');it.system.quantity=u['system.quantity'];}return ups;},
    deleteEmbeddedDocuments:async(t,ids)=>{for(const i of ids)inv.splice(inv.findIndex(x=>x.id===i),1);return ids;},
    createEmbeddedDocuments:async(t,docs,opts={})=>{
      if(failCreate&&!opts.keepId)throw Error('disk full');
      const out=docs.map((d,n)=>({id:opts.keepId?d._id:`new${n}`,name:d.name,system:structuredClone(d.system??{quantity:1}),flags:structuredClone(d.flags??{}),toObject(){return {_id:this.id,name:this.name,system:this.system,flags:this.flags};}}));
      inv.push(...out);return out;}};
  return a;};
const def=extra=>({id:'REC-TEST-PHIAL',entity_type:'Recipe',name:'[TEST] Phial',profession_id:'PROF-TEST',result_item_id:'ITEM-TEST-PHIAL',tier:'apprentice',additional_gp:15,
  ingredients:[{material_id:'MAT-TEST-LEAF',quantity:1}],...extra});
const recipeOf=extra=>normalizeRecipe({id:'REC-TEST-PHIAL',name:'[TEST] Phial',flags:{'ashen-gate-manager':{source:{definition:def(extra)}}}});
const resultData=()=>({name:'[TEST] Phial',type:'consumable',system:{quantity:1},flags:{'ashen-gate-profession-ledger':{sourceId:'ITEM-TEST-PHIAL'}}});
const alloc=(a,itemId='leaf',q=1)=>({materialId:'MAT-TEST-LEAF',name:'[TEST] Leaf',quantity:q,actorId:a.id,actorName:a.name,itemId,own:true});
const run=(crafter,recipe,allocations,opts={})=>executeCraft({crafter,recipe,allocations,resultData:resultData(),resultId:'ITEM-TEST-PHIAL',actorOf:id=>opts.actors?.[id]??crafter,canWrite:()=>true,feeGp:15,...opts});
const phials=a=>a.items.filter(i=>i.name==='[TEST] Phial');

test('outputQuantityOf: whole numbers 1-99 count; everything else is 1',()=>{
  for(const [v,want] of [[2,2],['3',3],[1,1],[99,99],[100,1],[0,1],[-2,1],[1.5,1],['x',1],['',1],[null,1],[undefined,1],[NaN,1],[true,1],[[],1],['2.5',1]])assert.equal(outputQuantityOf({output_quantity:v}),want,String(v));
  assert.equal(outputQuantityOf(null,undefined),1);
});
test('normalizeRecipe reads output_quantity from the stored definition',()=>{
  assert.equal(recipeOf({output_quantity:2}).outputQuantity,2);
  assert.equal(recipeOf({}).outputQuantity,1);
  assert.equal(recipeOf({output_quantity:'many'}).outputQuantity,1);
});
test('yield 1: one item, as before',async()=>{
  const a=actorOf('a','[TEST] Belwar',[leaf(1)]);
  const out=await run(a,recipeOf({}),[alloc(a)]);
  assert.equal(out.made,1);assert.equal(phials(a)[0].system.quantity,1);
});
test('yield 2: one stack of 2; materials and the fee are charged once',async()=>{
  const a=actorOf('a','[TEST] Belwar',[leaf(3)]);
  const out=await run(a,recipeOf({output_quantity:2}),[alloc(a)]);
  assert.equal(out.made,2);assert.equal(out.fee,15);
  assert.equal(phials(a).length,1);assert.equal(phials(a)[0].system.quantity,2);
  assert.equal(a.items.get('leaf').system.quantity,2,'one leaf used, once');
  assert.equal(a.system.currency.gp,35,'15 gp once');
});
test('yield 2 onto a stack the crafter already holds adds 2',async()=>{
  const held={id:'p',name:'[TEST] Phial',type:'consumable',system:{quantity:3},flags:{'ashen-gate-profession-ledger':{sourceId:'ITEM-TEST-PHIAL'}}};
  const a=actorOf('a','[TEST] Belwar',[leaf(1),held]);
  await run(a,recipeOf({output_quantity:2}),[alloc(a)]);
  assert.equal(a.items.get('p').system.quantity,5);
});
test('invalid yield makes 1',async()=>{
  for(const bad of [0,-1,1.5,'lots',null,500]){
    const a=actorOf('a','[TEST] Belwar',[leaf(1)]);
    const out=await run(a,recipeOf({output_quantity:bad}),[alloc(a)]);
    assert.equal(out.made,1,String(bad));assert.equal(phials(a)[0].system.quantity,1);
  }
});
test('party-supplied materials with a yield of 2: the owner pays the leaf, the crafter gets 2 and pays the fee',async()=>{
  const crafter=actorOf('a','[TEST] Belwar',[]),friend=actorOf('t','[TEST] Tarra',[leaf(1,'tleaf')]);
  const actors={a:crafter,t:friend};
  const out=await run(crafter,recipeOf({output_quantity:2}),[alloc(friend,'tleaf')],{actors});
  assert.equal(out.made,2);assert.equal(phials(crafter)[0].system.quantity,2);
  assert.equal(friend.items.get('tleaf'),undefined);assert.equal(crafter.system.currency.gp,35);assert.equal(friend.system.currency.gp,50);
});
test('failure creating the result restores materials and coins, and a retry charges once',async()=>{
  const a=actorOf('a','[TEST] Belwar',[leaf(1)],{pp:0,gp:50,ep:0,sp:0,cp:0},{failCreate:true});
  await assert.rejects(()=>run(a,recipeOf({output_quantity:2}),[alloc(a)]),/cancelled and materials were restored/);
  assert.equal(a.items.get('leaf').system.quantity,1,'leaf restored');assert.equal(a.system.currency.gp,50,'fee returned');assert.equal(phials(a).length,0);
  // retry on a healthy actor with the same inventory
  const b=actorOf('a','[TEST] Belwar',[leaf(1)]);
  await run(b,recipeOf({output_quantity:2}),[alloc(b)]);
  assert.equal(b.system.currency.gp,35);assert.equal(phials(b)[0].system.quantity,2);
});
test('failure adding to an existing stack restores everything',async()=>{
  const held={id:'p',name:'[TEST] Phial',type:'consumable',system:{quantity:3},flags:{'ashen-gate-profession-ledger':{sourceId:'ITEM-TEST-PHIAL'}}};
  const a=actorOf('a','[TEST] Belwar',[leaf(1),held],{pp:0,gp:50,ep:0,sp:0,cp:0},{failUpdateResult:true});
  await assert.rejects(()=>run(a,recipeOf({output_quantity:2}),[alloc(a)]),/restored/);
  assert.equal(a.items.get('leaf').system.quantity,1);assert.equal(a.system.currency.gp,50);assert.equal(a.items.get('p').system.quantity,3);
});
