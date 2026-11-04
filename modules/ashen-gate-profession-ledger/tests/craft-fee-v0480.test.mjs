// 0.48.0: a recipe's gp fee is taken from the crafter's coins in the same transaction as the materials.
// Mocked Foundry data only (no live UI): payment planning, refusal before any write, rollback, zero fee, retry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {planFee,feeBlocker,coinValues,executeCraft} from '../scripts/crafting.mjs';

const wallet=(pp=0,gp=0,ep=0,sp=0,cp=0)=>({pp,gp,ep,sp,cp});
const leafItem=qty=>({id:'leaf',name:'[TEST] Leaf',type:'loot',system:{quantity:qty},flags:{'ashen-gate-manager':{source:{sourceId:'MAT-TEST-LEAF',entityType:'Material'}}},toObject(){return {_id:this.id,name:this.name,type:this.type,system:structuredClone(this.system),flags:structuredClone(this.flags)};}});
const makeCrafter=(currency,{failCreateOnce=false,failCurrencyWrite=false}={})=>{
  const inv=[leafItem(2)];inv.get=i=>inv.find(x=>x.id===i);
  let fail=failCreateOnce;
  const a={id:'a',name:'[TEST] Belwar',system:{currency:{...currency}},items:inv,writes:0,
    update:async u=>{if(failCurrencyWrite)throw Error('disk full');a.writes++;for(const [k,v] of Object.entries(u)){const p=k.split('.');let o=a;while(p.length>1)o=o[p.shift()];o[p[0]]=v;}},
    updateEmbeddedDocuments:async(t,ups)=>{for(const u of ups){const it=inv.get(u._id);it.system.quantity=u['system.quantity'];}return ups;},
    deleteEmbeddedDocuments:async(t,ids)=>{for(const i of ids)inv.splice(inv.findIndex(x=>x.id===i),1);return ids;},
    createEmbeddedDocuments:async(t,docs,opts={})=>{
      if(fail&&!opts.keepId){fail=false;throw Error('disk full');}
      const out=docs.map((d,n)=>({id:opts.keepId?d._id:`new${n}`,name:d.name,system:d.system??{quantity:1},flags:d.flags??{},toObject(){return {_id:this.id,name:this.name,system:this.system,flags:this.flags};}}));
      inv.push(...out);return out;}};
  return a;};
const recipe={id:'REC-TEST-SALVE',name:'[TEST] Salve',ingredients:[{materialId:'MAT-TEST-LEAF',name:'Leaf',quantity:2}]};
const alloc=[{materialId:'MAT-TEST-LEAF',name:'[TEST] Leaf',quantity:2,actorId:'a',actorName:'[TEST] Belwar',itemId:'leaf',own:true}];
const run=(crafter,feeGp)=>executeCraft({crafter,recipe,allocations:alloc,resultData:{name:'[TEST] Salve',system:{quantity:1},flags:{}},resultId:'ITEM-TEST-SALVE',
  actorOf:()=>crafter,canWrite:()=>true,feeGp});
const total=c=>c.pp*1000+c.gp*100+c.ep*50+c.sp*10+c.cp;

test('exact pay: 20 gp from 20 gp, nothing else changes',async()=>{
  const a=makeCrafter(wallet(0,20,0,3,4));
  const out=await run(a,20);
  assert.deepEqual(a.system.currency,wallet(0,0,0,3,4));
  assert.equal(out.fee,20);
  assert.equal(a.items.find(i=>i.name==='[TEST] Salve')!==undefined,true);
  assert.equal(a.items.get('leaf'),undefined,'materials used');
});
test('pay with larger coins: a platinum is broken for change and the change comes back in gp',async()=>{
  const a=makeCrafter(wallet(1,5,0,0,0));
  // 15 gp fee: 5 gp from gp, the remaining 10 gp is exactly 1 pp
  await run(a,15);
  assert.deepEqual(a.system.currency,wallet(0,0,0,0,0));
  const b=makeCrafter(wallet(2,0,0,0,0));
  await run(b,15);
  assert.deepEqual(b.system.currency,wallet(0,5,0,0,0),'one pp spent whole, the second broken: change 5 gp');
  assert.equal(total(b.system.currency),total(wallet(2))-1500);
  const c=makeCrafter(wallet(0,0,0,0,300));
  await run(c,2.5);
  assert.deepEqual(c.system.currency,wallet(0,0,0,0,50),'fractional fee paid from copper');
});
test('insufficient funds: refused before anything is consumed, no partial state',async()=>{
  const a=makeCrafter(wallet(0,19,0,9,9));
  await assert.rejects(()=>run(a,20),/can.t pay the 20 gp fee \(has 19 gp 9 sp 9 cp\)\. Nothing was used\./);
  assert.equal(a.items.get('leaf').system.quantity,2,'materials untouched');
  assert.deepEqual(a.system.currency,wallet(0,19,0,9,9));
  assert.equal(a.writes,0);assert.equal(a.items.length,1,'no result item');
  assert.match(feeBlocker(a,20),/can.t pay/);assert.equal(feeBlocker(a,5),'');
});
test('zero fee is a no-op: no currency write, no fee reported',async()=>{
  for(const fee of [0,undefined,null,-3,NaN,'abc']){
    const a=makeCrafter(wallet());
    const out=await run(a,fee);
    assert.equal(out.fee,0,`fee ${fee}`);assert.equal(a.writes,0);
    assert.equal(feeBlocker(a,fee),'','a broke character is not blocked by a zero fee');
  }
});
test('retry does not double charge: a failed craft restores coins, the retry charges once',async()=>{
  const a=makeCrafter(wallet(0,50,0,0,0),{failCreateOnce:true});
  await assert.rejects(()=>run(a,20),/materials were restored/);
  assert.deepEqual(a.system.currency,wallet(0,50,0,0,0),'coins put back');
  assert.equal(a.items.get('leaf').system.quantity,2,'materials put back');
  await run(a,20);
  assert.equal(a.system.currency.gp,30,'charged exactly once');
});
test('a failed coin write uses nothing',async()=>{
  const a=makeCrafter(wallet(0,50,0,0,0),{failCurrencyWrite:true});
  await assert.rejects(()=>run(a,20),/materials were restored/);
  assert.equal(a.items.get('leaf').system.quantity,2);assert.equal(a.system.currency.gp,50);
});
test('conversion follows dnd5e CONFIG.DND5E.currencies when it is usable, else the standard rates',()=>{
  assert.deepEqual(coinValues(undefined),{pp:1000,gp:100,ep:50,sp:10,cp:1});
  const cfg={pp:{conversion:{into:'gp',each:10}},gp:{conversion:{into:'ep',each:2}},ep:{conversion:{into:'sp',each:5}},sp:{conversion:{into:'cp',each:10}},cp:{}};
  assert.deepEqual(coinValues(cfg),{pp:1000,gp:100,ep:50,sp:10,cp:1});
  assert.deepEqual(coinValues({pp:{}}),{pp:1000,gp:100,ep:50,sp:10,cp:1},'unusable config: standard');
  assert.equal(planFee(wallet(0,3),4).ok,false);
});
