import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import {startingRecipePlan,isStartingRecipe} from '../scripts/assign.mjs';
import {normalizeRecipe} from '../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
// 0.50.0: professionCheck (owner or GM, reads only) and grantRecipe (GM only), the public calls Downtime uses.
const hooks={},errors=[],infos=[],writes=[];let api,confirmAnswer=true,failFor=null;
const values={partyRoster:['ana','bo','cy','npc','loner'],libraryData:{schema:'ag-ledger/0.1',recipes:[],materials:[]},checkMapping:{}};
const gm={id:'gm',isGM:true,name:'GM',active:true},alice={id:'u1',isGM:false,name:'Alice',active:true};
const users=[gm,alice];
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
class FakeDialog{constructor(o){this.opts=o;}render(){return this;}static async wait(o){FakeDialog.last=o;return confirmAnswer;}}
globalThis.foundry={applications:{api:{ApplicationV2:class{async _prepareContext(){return {};}render(){this.rendered=true;return this;}},HandlebarsApplicationMixin:c=>c,DialogV2:FakeDialog}},utils:{escapeHTML:esc,randomID:()=>`id${Math.random().toString(36).slice(2,10)}`}};
globalThis.Hooks={once:(n,f)=>hooks[n]=f,on:()=>{},callAll:()=>{}};
globalThis.ui={notifications:{info:m=>infos.push(String(m)),error:e=>errors.push(String(e)),warn:()=>{}}};
const def=(id,type,extra={})=>({id,entity_type:type,version:'0.1.0',refs:[],...extra});
const src=(id,type,{visibility='player',status='approved',definition=null}={})=>({'ashen-gate-manager':{source:{sourceId:id,entityType:type,visibility,status,version:'0.1.0',refs:[],...(definition?{definition}:{})}}});
const worldDoc=(id,name,flags)=>({id,uuid:`Item.${id}`,name,img:'',type:'loot',flags,system:{description:{value:''}},testUserPermission:u=>u.isGM,
  toObject(){return {_id:this.id,name:this.name,type:this.type,flags:structuredClone(this.flags),system:structuredClone(this.system)};}});
const recipe=(wid,id,name,prof,{starting=true,status='approved',visibility='player'}={})=>worldDoc(wid,`Recipe: ${name}`,src(id,'Recipe',{status,visibility,
  definition:def(id,'Recipe',{name,profession_id:prof,tier:'apprentice',...(starting?{starting:true}:{}),ingredients:[{material_id:'MAT-TEST-LEAF',quantity:1}]})}));
const world=[
  recipe('w1','REC-TEST-SALVE','[TEST] Salve','PROF-TEST-ALCHEMY'),
  recipe('w2','REC-TEST-TEA','[TEST] Tea','PROF-TEST-ALCHEMY'),
  recipe('w3','REC-TEST-BOMB','[TEST] Bomb','PROF-TEST-ALCHEMY',{starting:false}),
  recipe('w4','REC-TEST-DRAFT','[TEST] Draft Brew','PROF-TEST-ALCHEMY',{status:'draft'}),
  recipe('w5','REC-TEST-SECRET','[TEST] Secret Tonic','PROF-TEST-ALCHEMY',{visibility:'gm'}),
  recipe('w6','REC-TEST-POULTICE','[TEST] Poultice','PROF-TG-HERBALISM'),
  recipe('w7','REC-TEST-NAIL','[TEST] Nail','PROF-TG-BLACKSMITHING'),
  worldDoc('wprof','[TEST] Alchemy — Profession',src('PROF-TEST-ALCHEMY','Profession',{definition:def('PROF-TEST-ALCHEMY','Profession',{name:'[TEST] Alchemy'})})),
];
const held=(id,name,flags,qty=1,type='loot')=>({id,name,type,system:{quantity:qty,description:{value:''}},flags});
const makeActor=(id,name,{type='character',owner=true,items=[],known=[],backup=false}={})=>{const inv=[...items];inv.get=i=>inv.find(x=>x.id===i);
  const a={id,name,type,hasPlayerOwner:owner,items:inv,
    flags:{'ashen-gate-profession-ledger':{knownRecipes:[...known]},...(backup?{'ashen-gate-character-hub':{levelBackup:{of:'ana'}}}:{})},
    testUserPermission:(u)=>u.isGM||u.id==='u1',
    setFlag:async(scope,key,v)=>{if(failFor===id)throw Error('[TEST] disk full');writes.push({id,key,v:structuredClone(v)});a.flags[scope]??={};a.flags[scope][key]=structuredClone(v);},
    createEmbeddedDocuments:async()=>{throw Error('no Items may be created');},deleteEmbeddedDocuments:async()=>{throw Error('no Items may be deleted');},
    updateEmbeddedDocuments:async()=>{throw Error('no Items may be changed');}};
  return a;};
const alchemy=()=>held('p-alch','[TEST] Alchemy — Profession',src('PROF-TEST-ALCHEMY','Profession'),1,'feat');
// Ana: tagged Alchemy, knows Tea, holds a Salve recipe item (never used up). Bo: an untagged "Herbalism" feature (matched by key).
const ana=makeActor('ana','[TEST] Ana',{items:[alchemy(),held('r-salve','Recipe: [TEST] Salve',src('REC-TEST-SALVE','Recipe'),2)],known:['REC-TEST-TEA']});
const bo=makeActor('bo','[TEST] Bo',{items:[held('p-herb','Herbalism',{},1,'feat')]});
const cy=makeActor('cy','[TEST] Cy');
const npc=makeActor('npc','[TEST] Goblin',{type:'npc',owner:false,items:[alchemy()]});
const loner=makeActor('loner','[TEST] Hireling',{owner:false,items:[alchemy()]});
const backup=makeActor('bak','[TEST] Ana - level 3',{items:[alchemy()],backup:true});
const all=[ana,bo,cy,npc,loner,backup];
const ledgerModule={active:true,version:MODULE_VERSION,set api(v){api=v},get api(){return api}};
globalThis.game={user:gm,users:{contents:users,get:id=>users.find(u=>u.id===id),get activeGM(){return gm;}},items:{contents:world,get:id=>world.find(x=>x.id===id)},
  actors:{contents:all,get:id=>all.find(a=>a.id===id)},socket:{emit:()=>{},on:()=>{}},
  modules:{get:id=>id==='ashen-gate-profession-ledger'?ledgerModule:null},settings:{register:()=>{},registerMenu:()=>{},get:(m,k)=>values[k],set:async(m,k,v)=>{values[k]=v;}}};
const entry=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../scripts/main.js');
await import(pathToFileURL(entry));hooks.init();hooks.ready();
const known=a=>a.flags['ashen-gate-profession-ledger'].knownRecipes;
const reset=()=>{ana.flags['ashen-gate-profession-ledger'].knownRecipes=['REC-TEST-TEA'];bo.flags['ashen-gate-profession-ledger'].knownRecipes=[];writes.length=0;failFor=null;};
const statusOf=(p,actorId,recipeId)=>p.rows.find(r=>r.actorId===actorId&&r.recipeId===recipeId)?.status;

test('professionCheck: the Ledger\'s own check for a profession; null for an unknown one; a stranger is refused', () => {
  const plan=api.professionCheck(ana,'PROF-TEST-ALCHEMY');
  assert.ok(plan&&Array.isArray(plan.options)&&plan.options.length>0, JSON.stringify(plan));
  assert.ok(plan.options.every(o=>(o.kind==='tool'||o.kind==='skill')&&typeof o.key==='string'));
  assert.ok(Number.isInteger(plan.selected)&&plan.selected>=0&&plan.selected<plan.options.length);
  assert.equal(api.professionCheck(ana,'PROF-TEST-NOPE'),null);
  const stranger=makeActor('x','[TEST] Stranger');stranger.testUserPermission=()=>false;
  game.user=alice;
  try { assert.throws(()=>api.professionCheck(stranger,'PROF-TEST-ALCHEMY'),/denied/); assert.ok(api.professionCheck(ana,'PROF-TEST-ALCHEMY')); }
  finally { game.user=gm; }
});

test('grantRecipe: GM only; adds to known recipes once, records it as granted, makes no Item', async () => {
  reset();
  game.user=alice;
  try { await assert.rejects(api.grantRecipe(cy,'REC-TEST-BOMB'),/Only the GM/); } finally { game.user=gm; }
  assert.deepEqual(await api.grantRecipe(cy,'REC-TEST-BOMB'),{ok:true,already:false,message:'[TEST] Cy learned [TEST] Bomb.'});
  assert.deepEqual(known(cy),['REC-TEST-BOMB']);
  assert.deepEqual(cy.flags['ashen-gate-profession-ledger'].grantedRecipes,['REC-TEST-BOMB']);
  assert.equal((await api.grantRecipe(cy,'REC-TEST-BOMB')).already,true);
  assert.deepEqual(known(cy),['REC-TEST-BOMB'],'never duplicated');
  assert.equal((await api.grantRecipe(cy,'REC-TEST-GONE')).ok,false);
});
