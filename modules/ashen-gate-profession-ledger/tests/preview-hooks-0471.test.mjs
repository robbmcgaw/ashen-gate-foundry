import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
// 0.47.1: the recipe previews are a derived cache. Only changes that can affect them (a real player character's known recipes / recipe Items,
// a world definition Item) schedule a republish; synthetic token actors and their Items, HP, effects and the preview flag itself never do. Mocked Foundry; [TEST] data.
const ID='ashen-gate-profession-ledger';
const hooks={},handlers={};
const gm={id:'gm',isGM:true,name:'GM',active:true},alice={id:'u1',isGM:false,name:'Alice',active:true};
const values={partyRoster:[],libraryData:{schema:'ag-ledger/0.1',recipes:[],materials:[]},checkMapping:{}};
globalThis.foundry={applications:{api:{ApplicationV2:class{async _prepareContext(){return {};}render(){return this;}},HandlebarsApplicationMixin:c=>c,DialogV2:class{}}},utils:{escapeHTML:s=>String(s??''),randomID:()=>'x'}};
globalThis.Hooks={once:(n,f)=>hooks[n]=f,on:(n,f)=>{(handlers[n]??=[]).push(f);},callAll:()=>{}};
globalThis.ui={notifications:{info:()=>{},error:()=>{},warn:()=>{}}};
const mkActor=(id,{owner=true,type='character',extra={}}={})=>{const a={id,name:`[TEST] ${id}`,type,hasPlayerOwner:owner,documentName:'Actor',items:[],flags:{},system:{},sets:[],
  setFlag:async(s,k,v)=>{a.sets.push(k);},testUserPermission:()=>true,...extra};return a;};
const pc=mkActor('pc'),npc=mkActor('npc',{type:'npc',owner:false});
const synthetic=mkActor('pc',{extra:{isToken:true,parent:{documentName:'Token'}}}); // same id as the world actor, but a different (token) document
const stray=mkActor('stray'); // looks like a character but is not in game.actors
let contentsReads=0;
const actorList=[pc,npc];
const ledgerModule={active:true,version:MODULE_VERSION,set api(v){this._api=v},get api(){return this._api}};
globalThis.game={user:gm,users:{contents:[gm,alice],get:id=>[gm,alice].find(u=>u.id===id),get activeGM(){return gm;}},items:{contents:[],get:()=>null},
  actors:{get contents(){contentsReads++;return actorList;},get:id=>actorList.find(a=>a.id===id)},socket:{emit:()=>{},on:()=>{}},journal:[],
  modules:{get:id=>id===ID?ledgerModule:null},settings:{register:()=>{},registerMenu:()=>{},get:(m,k)=>values[k],set:async(m,k,v)=>{values[k]=v;}}};
mock.timers.enable({apis:['setTimeout']});
const entry=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../scripts/main.js');
const {_test}=await import(pathToFileURL(entry));hooks.init();hooks.ready();
const settle=async()=>{mock.timers.tick(2000);for(let i=0;i<10;i++)await Promise.resolve();};
await settle();
const affected=_test.previewsAffectedBy;
const fire=async(hook,doc,changes={},...rest)=>{await settle();contentsReads=0;for(const h of handlers[hook]??[])h(doc,changes,...rest);await settle();return contentsReads>0;};
const recipeItem=(parent)=>({id:'ri',documentName:'Item',parent,name:'Recipe: [TEST] Tonic',type:'loot',flags:{'ashen-gate-manager':{source:{sourceId:'REC-TEST-TONIC',entityType:'Recipe'}}}});
const worldItem=(type='Material',id='MAT-TEST-LEAF')=>({id:'wi',documentName:'Item',parent:null,name:'[TEST] World',flags:{'ashen-gate-manager':{source:{sourceId:id,entityType:type}}}});

test('synthetic token actors and their Items never schedule a publish',async()=>{
  assert.equal(await fire('updateActor',synthetic,{flags:{[ID]:{knownRecipes:['REC-TEST-TONIC']}}}),false);
  assert.equal(await fire('updateActor',synthetic,{system:{attributes:{hp:{value:1}}}}),false);
  assert.equal(await fire('createItem',recipeItem(synthetic)),false);
  assert.equal(await fire('updateItem',recipeItem(synthetic)),false);
  assert.equal(await fire('deleteItem',recipeItem(synthetic)),false);
  assert.equal(await fire('createItem',{documentName:'ActiveEffect',parent:synthetic}),false);
  assert.equal(await fire('updateActor',stray,{flags:{[ID]:{knownRecipes:['REC-TEST-TONIC']}}}),false,'not in game.actors');
  assert.equal(await fire('createItem',recipeItem(stray)),false);
  assert.equal(await fire('updateActor',npc,{flags:{[ID]:{knownRecipes:['REC-TEST-TONIC']}}}),false,'not a player character');
});
test('a real player character recipe change or known-recipes update schedules one debounced publish',async()=>{
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{knownRecipes:['REC-TEST-TONIC']}}}),true);
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{'-=knownRecipes':null}}}),true);
  for(const h of ['createItem','updateItem','deleteItem'])assert.equal(await fire(h,recipeItem(pc)),true,h);
  // debounce: a burst is one publish
  await settle();contentsReads=0;for(let i=0;i<5;i++)for(const h of handlers.createItem)h(recipeItem(pc),{});await settle();
  assert.equal(contentsReads,1);
});
test('HP, slots, effects, other Items and the preview/favorites flags on a real character do not republish',async()=>{
  assert.equal(await fire('updateActor',pc,{system:{attributes:{hp:{value:3}}}}),false);
  assert.equal(await fire('updateActor',pc,{system:{spells:{spell1:{value:0}}}}),false);
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{recipePreviews:{schema:'x'}}}}),false);
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{favorites:[]}}}),false);
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{professionProgress:{}}}}),false);
  assert.equal(await fire('createItem',{id:'sw',documentName:'Item',parent:pc,name:'[TEST] Sword',type:'weapon',flags:{}}),false);
  assert.equal(await fire('createItem',{documentName:'ActiveEffect',parent:pc}),false);
});
test('world definition Items do, compendium or non-definition Items do not',async()=>{
  for(const h of ['createItem','updateItem','deleteItem'])assert.equal(await fire(h,worldItem()),true,h);
  assert.equal(await fire('updateItem',worldItem('Recipe','REC-TEST-TONIC')),true);
  assert.equal(await fire('updateItem',{...worldItem(),pack:'world.x'}),false);
  assert.equal(await fire('updateItem',{id:'plain',documentName:'Item',parent:null,flags:{}}),false);
});
test('bulk writes wake nothing and non-GM clients never publish',async()=>{
  assert.equal(await fire('updateActor',pc,{flags:{[ID]:{knownRecipes:[]}}},{agBulk:true}),false);
  game.user=alice;
  assert.equal(affected('updateActor',pc,{flags:{[ID]:{knownRecipes:[]}}}),false);
  assert.equal(affected('createItem',worldItem()),false);
  await assert.rejects(()=>_test.publishActorPreviews(pc),/Only the GM/);
  game.user=gm;
});
test('unchanged previews write nothing',async()=>{
  pc.sets.length=0;
  assert.equal((await _test.publishActorPreviews(pc)).changed,false);
  assert.equal((await _test.publishAllPreviews()).changed,0);
  assert.deepEqual(pc.sets,[]);
});
