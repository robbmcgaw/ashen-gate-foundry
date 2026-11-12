// 0.45.0 The Combat Rolls panel moved to Ashen Gate | Combat Rolls. Utilities keeps nothing of it except a pointer. Mocked Foundry: logic, not the live UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {ID} from '../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');
const handlers={once:new Map(),on:new Map()};
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(){this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',isGM:true,active:true};
const settings=new Map(),hooks=[],sockets=[];
globalThis.game={user:gm,settings:{register:(ns,key,opts)=>settings.set(`${ns}.${key}`,{value:opts.default}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async()=>{}},modules:new Map([[ID,{id:ID,api:{},active:true}]]),actors:[],tables:[],users:[],messages:new Map(),socket:{emit:()=>{},on:(...a)=>sockets.push(a)}};
globalThis.ui={actors:null,notifications:{info:()=>{},error:()=>{}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>{hooks.push(k);return 1;},off:()=>{},callAll:()=>{}};
await import('../scripts/main.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');

test('none of the Combat Rolls files, settings or hooks remain',()=>{
  for(const f of ['attack-panel','attack-panel-core','activity-kinds-core','cast-core','cast-dnd5e','cast-view','panel-extras','panel-extras-core','roll-grants-core','roll-grants-table','action-history','action-history-core'])assert.equal(existsSync(new URL(`../scripts/${f}.mjs`,import.meta.url)),false,f);
  for(const k of settings.keys())assert.doesNotMatch(k,/attackPanel|actionHistory/,k);
  assert.equal(hooks.some(h=>/dnd5e\./.test(h)),false,'no dnd5e hook is registered');
  assert.doesNotMatch(read('../styles/utilities.css'),/\.agp-|\.agh-/);
  const src=readdirSync(new URL('../scripts/',import.meta.url)).map(f=>read(`../scripts/${f}`)).join('\n');
  assert.doesNotMatch(src,/consume-grant|history-entry|agPanel|attackPanel/);
});
test('the api has every group it had, and none for the panel',()=>{
  const api=game.modules.get(ID).api;
  for(const g of ['conditions','rolls','playerAccess'])assert.ok(api[g]!==undefined,g);
  for(const g of ['stash','embed','currency','gold','awardGold','undoGoldAward'])assert.equal(api[g],undefined,`${g} is Party Fund's now (a deprecated shim appears only while Party Fund is active)`);
  assert.equal(api.combatRolls,undefined);
  assert.equal(api.purse,undefined); assert.equal(api.shops,undefined);
});
test('GM Setup points to the new module only while it is not active',()=>{
  const src=read('../scripts/main.mjs');
  assert.match(src,/Combat Rolls is now its own module: Ashen Gate \| Combat Rolls/);
  assert.match(src,/COMBAT_ROLLS_ID='ashen-gate-combat-rolls'/); assert.match(src,/const combatRollsActive=\(\)=>game\.modules\?\.get\?\.\(COMBAT_ROLLS_ID\)\?\.active===true/);
  assert.match(src,/combatRollsPointer=\(\)=>combatRollsActive\(\)\?'':/);
});
test('the docs say where the panel went',()=>{
  assert.match(read('../README.md'),/ashen-gate-combat-rolls/); assert.match(read('../CHANGELOG.md'),new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.equal(JSON.parse(read('../module.json')).version,MODULE_VERSION);
});
