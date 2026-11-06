// 0.48.5: the character's recipe list plans every recipe against the same party stock, so it reads each Actor's Items once.
// The plan must be what the per-recipe read gave: same allocations, same order, same counts. Mocked Foundry: logic only.
import assert from 'node:assert/strict';
import test from 'node:test';
import {planCraft,memoStock,materialStock} from '../scripts/crafting.mjs';
import {norm} from '../scripts/core.mjs';

// The matching rule as it was in 0.48.1, kept here as the reference.
function refMatches(item,ing,materialDefs){
  if(ing.materialId&&item.sourceId)return item.sourceId===ing.materialId;
  if(item.sourceId)return false;
  const expected=(ing.name&&ing.name!==ing.materialId?ing.name:null)??materialDefs.find(m=>m.id===ing.materialId)?.name;
  return Boolean(expected)&&norm(item.name)===norm(expected);
}
function refPlan(recipe,crafter,contributors,{materialDefs=[],playerView=false,nameOf=ing=>ing.name}={}){
  const actors=[crafter,...contributors.filter(a=>a&&a.id!==crafter?.id)];
  const stock=actors.flatMap(actor=>materialStock(actor,{playerView}).map(i=>({...i,actor,left:i.qty})));
  const requirements=[],allocations=[];
  for(const ing of recipe?.ingredients??[]){
    let needed=ing.quantity;
    const hits=stock.filter(s=>refMatches(s,ing,materialDefs));
    const own=hits.filter(s=>s.actor.id===crafter.id).reduce((n,s)=>n+s.left,0);
    const party=hits.reduce((n,s)=>n+s.left,0);
    for(const s of hits){
      if(!needed)break;
      const take=Math.min(needed,s.left);if(take<1)continue;
      allocations.push({materialId:ing.materialId??null,name:nameOf(ing)||s.name,quantity:take,actorId:s.actor.id,actorName:s.actor.name,itemId:s.id,own:s.actor.id===crafter.id});
      s.left-=take;needed-=take;
    }
    requirements.push({materialId:ing.materialId??null,name:nameOf(ing)||hits[0]?.name||'',required:ing.quantity,own,party,missing:needed});
  }
  const missing=requirements.filter(r=>r.missing>0),foreign=allocations.filter(a=>!a.own);
  return {requirements,allocations,missing,foreign,ready:Boolean(recipe?.hasStructuredIngredients)&&!missing.length,ownReady:Boolean(recipe?.hasStructuredIngredients)&&!missing.length&&!foreign.length};
}
const item=(id,name,{sourceId=null,qty=1,vis='player'}={})=>({id,name,type:'loot',system:{quantity:qty},flags:sourceId?{'ashen-gate-manager':{source:{sourceId,entityType:'Material',visibility:vis,status:'approved'}}}:{}});
const mats=[{id:'MAT-A',name:'Iron Ore'},{id:'MAT-B',name:'Salt!'},{id:'MAT-C',name:'???'},{id:'MAT-D',name:'Silk'},{id:'MAT-A',name:'Duplicate Iron'}];
const actors=()=>{
  let reads=0;
  const mk=(id,items)=>({id,name:'Actor '+id,get items(){reads++;return items;}});
  return {reads:()=>reads,list:[
    mk('a',[item('1','Iron Ore',{sourceId:'MAT-A',qty:3}),item('2','iron ore',{qty:2}),item('3','Salt',{qty:4}),item('4','Gear'),item('5','Cloth',{sourceId:'MAT-X',qty:9}),item('6','!!!',{qty:1}),item('7','Silk',{sourceId:'MAT-D',qty:1,vis:'gm'})]),
    mk('b',[item('8','IRON-ORE',{qty:5}),item('9','Iron Ore',{sourceId:'MAT-A',qty:1}),item('10','Silk',{qty:2}),item('11','???',{qty:6}),item('12','Silk',{sourceId:'MAT-D',qty:2})]),
    mk('c',[item('13','Salt!',{qty:1}),item('14','Iron Ore',{qty:0}),item('15','Silk',{sourceId:'MAT-D',qty:7})])
  ]};
};
const recipes=[
  {id:'R1',hasStructuredIngredients:true,ingredients:[{materialId:'MAT-A',quantity:7},{materialId:'MAT-D',quantity:3}]},
  {id:'R2',hasStructuredIngredients:true,ingredients:[{materialId:'MAT-B',quantity:3},{materialId:'MAT-C',quantity:2},{materialId:'MAT-ZZ',quantity:1}]},
  {id:'R3',hasStructuredIngredients:true,ingredients:[{materialId:'MAT-A',name:'Iron Ore',quantity:2},{materialId:'MAT-Q',name:'MAT-Q',quantity:1},{materialId:null,name:'Silk',quantity:4}]},
  {id:'R4',hasStructuredIngredients:false,ingredients:[]},
  {id:'R5',hasStructuredIngredients:true,ingredients:[{name:'!!!',quantity:1},{materialId:'MAT-X',quantity:3}]}
];
test('planCraft with a shared stock gives the plan the per-recipe read gave, for every recipe and for every crafter',()=>{
  for(const playerView of [false,true]){
    const w=actors(),stockOf=memoStock({playerView});
    for(const crafter of w.list)for(const contributors of [[],w.list,w.list.slice().reverse()])for(const recipe of recipes){
      const opts={materialDefs:mats,playerView,nameOf:ing=>ing.name};
      const want=refPlan(recipe,crafter,contributors,opts);
      assert.deepEqual(planCraft(recipe,crafter,contributors,opts),want,'no shared stock');
      assert.deepEqual(planCraft(recipe,crafter,contributors,{...opts,stockOf}),want,`shared stock ${recipe.id} ${crafter.id} playerView=${playerView}`);
    }
  }
});
test('a shared stock reads each Actor once, however many recipes are planned',()=>{
  const w=actors(),stockOf=memoStock({});
  for(let i=0;i<20;i++)for(const recipe of recipes)planCraft(recipe,w.list[0],w.list,{materialDefs:mats,stockOf});
  assert.equal(w.reads(),3);
});
test('the shared stock is not changed by planning (a second plan sees the same quantities)',()=>{
  const w=actors(),stockOf=memoStock({}),opts={materialDefs:mats,stockOf};
  const first=planCraft(recipes[0],w.list[0],w.list,opts);
  assert.deepEqual(planCraft(recipes[0],w.list[0],w.list,opts),first);
});
