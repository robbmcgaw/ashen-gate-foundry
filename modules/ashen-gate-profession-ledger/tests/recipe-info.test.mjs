import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
// recipeInfo (owner or GM, reads only): the recipe facts Downtime needs, under the Ledger's own visibility rules.
const hooks={};let api;
const values={partyRoster:['ana','bo'],libraryData:{schema:'ag-ledger/0.1',recipes:[],materials:[]},checkMapping:{},playerAccessEnabled:true};
const gm={id:'gm',isGM:true,name:'GM',active:true},alice={id:'u1',isGM:false,name:'Alice',active:true},bob={id:'u2',isGM:false,name:'Bob',active:true};
const users=[gm,alice,bob];
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
globalThis.foundry={applications:{api:{ApplicationV2:class{async _prepareContext(){return {};}render(){this.rendered=true;return this;}},HandlebarsApplicationMixin:c=>c,DialogV2:class{static async wait(){return true;}}}},utils:{escapeHTML:esc,randomID:()=>`id${Math.random().toString(36).slice(2,10)}`}};
globalThis.Hooks={once:(n,f)=>hooks[n]=f,on:()=>{},callAll:()=>{}};
globalThis.ui={notifications:{info:()=>{},error:()=>{},warn:()=>{}}};
const def=(id,type,extra={})=>({id,entity_type:type,version:'0.1.0',refs:[],...extra});
const src=(id,type,{visibility='player',status='approved',definition=null}={})=>({'ashen-gate-manager':{source:{sourceId:id,entityType:type,visibility,status,version:'0.1.0',refs:[],...(definition?{definition}:{})}}});
// World recipe documents every player may observe (as Manager imports player-visible ones).
const worldDoc=(id,name,flags)=>({id,uuid:`Item.${id}`,name,img:'',type:'loot',flags,ownership:{default:2},system:{description:{value:''}},testUserPermission:()=>true,
  toObject(){return {_id:this.id,name:this.name,type:this.type,flags:structuredClone(this.flags),system:structuredClone(this.system)};}});
const recipe=(wid,id,name,prof,{status='approved',visibility='player',effort='short',tier='apprentice',kind}={})=>worldDoc(wid,`Recipe: ${name}`,src(id,'Recipe',{status,visibility,
  definition:def(id,'Recipe',{name,profession_id:prof,tier,effort,...(kind?{kind}:{}),ingredients:[{material_id:'MAT-TEST-LEAF',quantity:1}],gm_notes:'[TEST] secret note'})}));
const world=[
  recipe('w1','REC-TEST-SALVE','[TEST] Salve','PROF-TEST-ALCHEMY'),
  recipe('w2','REC-TEST-TEA','[TEST] Tea','PROF-TEST-ALCHEMY',{effort:'long',tier:'journeyman'}),
  recipe('w3','REC-TEST-BOMB','[TEST] Bomb','PROF-TEST-ALCHEMY'),
  recipe('w4','REC-TEST-DRAFT','[TEST] Draft Brew','PROF-TEST-ALCHEMY',{status:'draft'}),
  recipe('w5','REC-TEST-SECRET','[TEST] Secret Tonic','PROF-TEST-ALCHEMY',{visibility:'gm'}),
  recipe('w6','REC-TEST-GATED','[TEST] Gated Oil','PROF-TEST-ALCHEMY',{visibility:'reveal_gated'}),
  recipe('w7','REC-TEST-OLD','[TEST] Old Ink','PROF-TEST-ALCHEMY',{status:'retired'}),
  recipe('w8','REC-TEST-NAIL','[TEST] Nail','PROF-TG-BLACKSMITHING',{effort:'extended'}),
];
const held=(id,name,flags,qty=1,type='loot')=>({id,name,type,system:{quantity:qty,description:{value:''}},flags});
const makeActor=(id,name,{owners=['u1'],items=[],known=[]}={})=>{const inv=[...items];inv.get=i=>inv.find(x=>x.id===i);
  return {id,name,type:'character',hasPlayerOwner:true,items:inv,flags:{'ashen-gate-profession-ledger':{knownRecipes:[...known]}},
    testUserPermission:(u)=>u.isGM||owners.includes(u.id),setFlag:async()=>{throw Error('recipeInfo must not write');}};};
// Ana knows Tea, the draft, the GM-only and the reveal-gated recipe, a retired one and a stale id, and holds a Salve recipe item.
const ana=makeActor('ana','[TEST] Ana',{items:[held('r-salve','Recipe: [TEST] Salve',src('REC-TEST-SALVE','Recipe'),1)],
  known:['REC-TEST-TEA','REC-TEST-DRAFT','REC-TEST-SECRET','REC-TEST-GATED','REC-TEST-OLD','REC-TEST-GONE','REC-TEST-NAIL']});
const bo=makeActor('bo','[TEST] Bo',{owners:['u2']});
const all=[ana,bo];
const ledgerModule={active:true,version:MODULE_VERSION,set api(v){api=v},get api(){return api}};
globalThis.game={user:gm,users:{contents:users,get:id=>users.find(u=>u.id===id),get activeGM(){return gm;}},items:{contents:world,get:id=>world.find(x=>x.id===id)},
  actors:{contents:all,get:id=>all.find(a=>a.id===id)},socket:{emit:()=>{},on:()=>{}},
  modules:{get:id=>id==='ashen-gate-profession-ledger'?ledgerModule:null},settings:{register:()=>{},registerMenu:()=>{},get:(m,k)=>values[k],set:async(m,k,v)=>{values[k]=v;}}};
const entry=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../scripts/main.js');
await import(pathToFileURL(entry));hooks.init();hooks.ready();
const as=(user,fn)=>{const was=game.user;game.user=user;try{return fn();}finally{game.user=was;}};
const ids=list=>list.map(r=>r.id);
const FIELDS=['effort','id','kind','name','profession','professionId','tier'];

test('recipeInfo: GM, no ids: the character\'s known recipes (drafts and GM-only too), never retired or stale ones, with only the partner fields', () => {
  const list=api.recipeInfo(ana);
  assert.deepEqual(ids(list),['REC-TEST-DRAFT','REC-TEST-GATED','REC-TEST-NAIL','REC-TEST-SECRET','REC-TEST-TEA']);
  const tea=list.find(r=>r.id==='REC-TEST-TEA');
  assert.deepEqual(Object.keys(tea).sort(),FIELDS,'no status, visibility, ingredients or notes');
  assert.equal(tea.name,'[TEST] Tea');assert.equal(tea.professionId,'PROF-TEST-ALCHEMY');assert.equal(tea.effort,'long');assert.equal(tea.tier,'journeyman');assert.equal(tea.kind,'craft');
  assert.ok(!JSON.stringify(list).includes('secret note'));
});

test('recipeInfo: a player never gets a draft, GM-only or reveal-gated recipe, even one their character knows or asks for by id', () => {
  const list=as(alice,()=>api.recipeInfo(ana));
  assert.deepEqual(ids(list),['REC-TEST-NAIL','REC-TEST-TEA']);
  assert.deepEqual(Object.keys(list[0]).sort(),FIELDS);
  const asked=as(alice,()=>api.recipeInfo(ana,['REC-TEST-DRAFT','REC-TEST-SECRET','REC-TEST-GATED','REC-TEST-TEA','REC-TEST-SALVE']));
  assert.deepEqual(ids(asked),['REC-TEST-SALVE','REC-TEST-TEA'],'only known or held, approved, player-visible recipes (Salve is held)');
  const text=JSON.stringify(asked);
  for(const word of ['Draft Brew','Secret Tonic','Gated Oil','secret note','gm'])assert.ok(!text.includes(word),word);
});

test('recipeInfo: a player cannot list the catalog: ids their character neither knows nor holds are left out, and a profession lists only known ones', () => {
  assert.deepEqual(ids(as(alice,()=>api.recipeInfo(ana,['REC-TEST-BOMB']))),[]);
  assert.deepEqual(ids(as(alice,()=>api.recipeInfo(ana,null,{professionId:'PROF-TEST-ALCHEMY'}))),['REC-TEST-TEA']);
});

test('recipeInfo: the GM asking for a player (playerView) gets exactly what the player would', () => {
  assert.deepEqual(api.recipeInfo(ana,null,{playerView:true}),as(alice,()=>api.recipeInfo(ana)));
  assert.deepEqual(ids(api.recipeInfo(ana,['REC-TEST-DRAFT','REC-TEST-SECRET','REC-TEST-TEA'],{playerView:true})),['REC-TEST-TEA']);
});

test('recipeInfo: the GM lists every live recipe of a profession (for Give recipe), drafts included, retired ones never', () => {
  assert.deepEqual(ids(api.recipeInfo(bo,null,{professionId:'PROF-TEST-ALCHEMY'})),['REC-TEST-BOMB','REC-TEST-DRAFT','REC-TEST-GATED','REC-TEST-SALVE','REC-TEST-SECRET','REC-TEST-TEA']);
  assert.deepEqual(ids(api.recipeInfo(bo,['REC-TEST-NAIL','REC-TEST-OLD','REC-TEST-NOPE'])),['REC-TEST-NAIL']);
  assert.deepEqual(ids(api.recipeInfo(ana,null,{professionId:'PROF-TG-BLACKSMITHING'})),['REC-TEST-NAIL']);
});

test('recipeInfo: owner or GM only; a player cannot read another player\'s character; bad ids are refused; nothing is written', () => {
  assert.throws(()=>as(bob,()=>api.recipeInfo(ana)),/denied/);
  assert.throws(()=>as(alice,()=>api.recipeInfo(bo)),/denied/);
  assert.throws(()=>api.recipeInfo(null),/No Actor/);
  assert.throws(()=>api.recipeInfo(ana,'REC-TEST-TEA'),/list/);
  assert.deepEqual(as(bob,()=>api.recipeInfo(bo)),[]);
});

test('recipeInfo: a player is refused while the GM has hidden the Ledger from players', () => {
  values.playerAccessEnabled=false;
  try { assert.throws(()=>as(alice,()=>api.recipeInfo(ana)),/hidden/); assert.ok(api.recipeInfo(ana).length); }
  finally { values.playerAccessEnabled=true; }
});
