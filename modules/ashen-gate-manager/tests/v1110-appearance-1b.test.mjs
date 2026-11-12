// Appearance stage 1b (0.111.0): ag-appearance/1, data-ag-scheme, a trimmed public state, Module looks in My Appearance.
// Mocked Foundry: proves logic and source text, not the live Forge UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppearanceController,APPEARANCE_CONTRACT,LEGACY_APPEARANCE_CONTRACT} from '../scripts/appearance.js';
import {declaredLook,listModuleLooks,setModuleLook,LOOK_CONTRACT} from '../scripts/module-looks.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const ctl=(world='',user='')=>createAppearanceController({currentUser:()=>({id:'u',isGM:true}),getSetting:k=>k==='worldSkin'?world:k==='userSkin'?user:'',setSetting:async()=>{},subscribeSettings:()=>()=>{}});

test('contract is ag-appearance/1 and the old string is kept as a legacy alias on the API',()=>{
  assert.equal(APPEARANCE_CONTRACT,'ag-appearance/1');assert.equal(LEGACY_APPEARANCE_CONTRACT,'ag-appearance/0.1-beta');
  assert.match(read('../scripts/main.js'),/contract:APPEARANCE_CONTRACT,\s*\/\/[^\n]*\n\s*legacyContract:LEGACY_APPEARANCE_CONTRACT/);
});

test('applyTo writes data-ag-scheme beside data-ag-skin for each skin (Match system, no system answer: the skin default mode)',()=>{
  for(const [id,scheme] of [['ag-default','dark'],['ag-tiles','dark'],['ag-hairline','dark'],['ag-broadsheet','light'],['ag-pane','dark']]){
    const root={style:{setProperty(){}},dataset:{}};
    ctl(id).applyTo(root);
    assert.equal(root.dataset.agSkin,id);assert.equal(root.dataset.agScheme,scheme,id);
  }
  const root={style:{setProperty(){}},dataset:{}};ctl('ag-gone').applyTo(root);
  assert.deepEqual([root.dataset.agSkin,root.dataset.agScheme],['ag-default','dark']);
});

test('the public snapshot is appearance only; the internal state still feeds Manager\'s own player-screen code',()=>{
  const c=ctl('ag-hairline');const pub=c.getAppearanceState();
  assert.deepEqual(Object.keys(pub).sort(),['adjustments','chat','compactPause','contract','effective','invalidUser','invalidWorld','mode','overrides','scheme','size','skin','source','userOverride','worldDefault'].sort());
  assert.equal(pub.contract,'ag-appearance/1');assert.equal(pub.skin,'ag-hairline');assert.equal(pub.scheme,'dark');assert.equal(pub.mode,'system');
  for(const k of ['playerSidebarTabs','playerSidebarTabsSaved','playerHandoutsOnly','playersFolderOnly','playerDockCorner','autoCollapseSeconds','playerDock','hidePlayersList'])assert.equal(k in pub,false,k);
  assert.ok('playerSidebarTabs' in c.getState()&&'autoCollapseSeconds' in c.getState(),'internal state unchanged');
  const main=read('../scripts/main.js');
  assert.match(main,/getState:\(\)=>appearanceController\.getAppearanceState\(\)/);
  assert.match(main,/Hooks\.callAll\('ag-appearance\.changed',appearanceController\.getAppearanceState\(\)\)/);
});

test('no module outside Manager reads the removed player-screen keys from Manager\'s appearance state',()=>{
  // The Dock reads its own state object (scripts/state.js); Hub, Utilities and Battle Sim only read skin, size and contract.
  for(const f of ['../../ashen-gate-character-hub/scripts/look.mjs','../../ashen-gate-utilities/scripts/main.mjs','../../ashen-gate-battle-sim/scripts/skin.mjs'])
    assert.doesNotMatch(read(f),/playerSidebarTabs|playerDockCorner|autoCollapseSeconds|collapsePlayerSidebar|hideSceneTools|playerHandoutsOnly|playersFolderOnly/,f);
});

// ---- Module looks
const look={id:'ledger',label:'Battle Ledger',description:'Parchment and leather tones.'};
const mod=(id,{active=true,flag=look,api}={})=>[id,{id,active,flags:flag?{'ashen-gate':{appearance:{contract:'ag-appearance/1',ownLook:flag}}}:{},api}];
const handle=(state={wants:true,on:true})=>({contract:LOOK_CONTRACT,isOn:()=>state.on,wants:()=>state.wants,setOn:async v=>{state.wants=Boolean(v);state.on=Boolean(v);}});
const gameOf=(...entries)=>({modules:new Map(entries)});

test('declaredLook reads the manifest flag and ignores incomplete declarations',()=>{
  assert.deepEqual(declaredLook(mod('a')[1]),look);
  for(const bad of [null,{},{flags:{}},{flags:{'ashen-gate':{appearance:{ownLook:{id:'x'}}}}},{flags:{'ashen-gate':{appearance:{ownLook:'yes'}}}}])assert.equal(declaredLook(bad),null);
});

test('Module looks lists only active declaring modules, available when the API answers',()=>{
  const state={wants:true,on:true};
  const g=gameOf(mod('ashen-gate-battle-sim',{api:{appearanceLook:handle(state)}}),mod('plain',{flag:null,api:{}}),mod('off',{active:false,api:{appearanceLook:handle()}}));
  const rows=listModuleLooks(g);
  assert.equal(rows.length,1);
  assert.deepEqual([rows[0].moduleId,rows[0].label,rows[0].available,rows[0].wants,rows[0].on,rows[0].reason],['ashen-gate-battle-sim','Battle Ledger',true,true,true,'']);
  assert.deepEqual(listModuleLooks(gameOf(mod('plain',{flag:null}))),[],'no declaring module: empty list');
  assert.deepEqual(listModuleLooks(null),[]);assert.deepEqual(listModuleLooks({}),[]);
});

test('a chosen look that yields to a Manager skin says so and stays usable',()=>{
  const [row]=listModuleLooks(gameOf(mod('m',{api:{appearanceLook:handle({wants:true,on:false})}})));
  assert.equal(row.available,true);assert.match(row.reason,/not showing/i);
});

test('a declared module with no API, a partial API or a throwing API is listed unavailable with a plain reason, never throws',()=>{
  const throwing={isOn(){throw new Error('boom');},wants:()=>true,setOn:async()=>{}};
  const g=gameOf(mod('missing',{api:{}}),mod('noapi',{}),mod('partial',{api:{appearanceLook:{isOn:()=>true}}}),mod('throws',{api:{appearanceLook:throwing}}));
  const rows=listModuleLooks(g);
  assert.equal(rows.length,4);
  for(const r of rows){assert.equal(r.available,false,r.moduleId);assert.match(r.reason,/^[A-Z].{20,}\.$/);assert.doesNotMatch(r.reason,/boom|undefined|TypeError/);}
});

test('setModuleLook calls the module\'s own setOn and returns the refreshed row; refusals carry a plain message',async()=>{
  const state={wants:true,on:true};
  const g=gameOf(mod('m',{api:{appearanceLook:handle(state)}}),mod('bad',{api:{}}),mod('fails',{api:{appearanceLook:{...handle(),setOn:async()=>{throw new Error('read-only world');}}}}));
  const row=await setModuleLook(g,'m',false);
  assert.equal(state.wants,false);assert.equal(row.wants,false);
  await assert.rejects(setModuleLook(g,'bad',true),/not added its look switch/);
  await assert.rejects(setModuleLook(g,'fails',true),/Battle Ledger could not be changed: read-only world/);
  await assert.rejects(setModuleLook(g,'nobody',true),/does not offer its own look/);
});

test('My Appearance shows the Module looks section with an empty state and applies looks at once (0.117.0)',()=>{
  const tpl=read('../templates/my-appearance.hbs'),main=read('../scripts/main.js');
  assert.match(tpl,/<legend>Module looks<\/legend>/);assert.match(tpl,/data-ap-look="\{\{moduleId\}\}"/);assert.match(tpl,/No module offers its own look/);
  assert.match(tpl,/\{\{#if disabled\}\} disabled\{\{\/if\}\}/);
  assert.match(main,/await setModuleLook\(game,moduleId,on\)/);
  assert.match(main,/looks:listModuleLooks\(game\)/);
});

test('the Dock entry, manifest and docs are in step with 0.111.0',()=>{
  const m=JSON.parse(read('../module.json'));
  assert.equal(m.version,MODULE_VERSION);assert.deepEqual(m.flags,{'ashen-gate':{defersDockTo:'ag-dock/1'}});
  assert.match(read('../CHANGELOG.md'),new RegExp(String.raw`^## ${MODULE_VERSION_RE} `));
  assert.match(read('../README.md'),/ag-appearance\/1/);assert.match(read('../README.md'),/Module looks/);
});
