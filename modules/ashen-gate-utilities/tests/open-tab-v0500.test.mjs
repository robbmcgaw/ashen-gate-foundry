// 0.50.0 api.openTab / api.canOpenTab (GM only). Header from the 0.26.0 test harness; original note:
// 0.26.0 UI cleanup: the window's tabs (six for the GM, no Roll Tables for players), Rolls → Current / History with a
// Start Rolls fold, the GM stash line (no On/Off toggle outside GM Setup), the vote prompt's purpose, GM Setup's unsaved
// edits guarded on tab switch, Help by topic, and the module's ui-parts helpers. Mocked Foundry globals: proves the
// markup and the logic, not the live Foundry window, focus or keyboard.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,createSession} from '../scripts/core.mjs';
import {button,emptyState,rowHTML,rowsHTML,focusKey,restoreFocus} from '../scripts/ui-parts.mjs';

const handlers={once:new Map(),on:new Map()};
let seen=[],answer='cancel';
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{
 ApplicationV2:class{constructor(options={}){this.options=options;this.rendered=false;this.renders=0;}async render(){this.rendered=true;this.renders++;return this;}async close(){this.rendered=false;return this;}},
 DialogV2:{prompt:async o=>{seen.push(o);},wait:async o=>{seen.push(o);return o.buttons.find(b=>b.action===answer).callback();}}
}}};
const gm={id:'gm',name:'GM',isGM:true,active:true};
const alice={id:'alice',name:'Alice',isGM:false,active:true};
const settings=new Map();
const flags=new Map();
const stash={id:'stash',name:'Ashen Gate | Party Stash',type:'npc',items:Object.assign([],{size:0}),system:{currency:{cp:0,sp:0,ep:0,gp:5,pp:0}},getFlag:(ns,k)=>flags.get(`stash.${ns}.${k}`),testUserPermission:()=>true,update:async()=>{}};
const actors=[];actors.get=id=>actors.find(a=>a.id===id);actors.find=Array.prototype.find.bind(actors);
const users=[gm,alice];users.get=id=>users.find(u=>u.id===id);
const modules=new Map([[ID,{id:ID,version:'9.9.9-test',api:{},active:true}]]);
globalThis.game={user:gm,users,actors,tables:[],messages:new Map(),i18n:{localize:x=>x},modules,
 settings:{register:(ns,key,opts)=>settings.set(`${ns}.${key}`,{value:opts.default,onChange:opts.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}}};
globalThis.CONFIG={DND5E:{skills:{acr:{label:'Acrobatics'},ath:{label:'Athletics'}}},statusEffects:[]};
globalThis.ui={actors:null,notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>{handlers.on.set(k,fn);return 1;},off:()=>{},callAll:()=>{}};
globalThis.ChatMessage={create:async m=>m,getSpeaker:()=>({})};
const main=await import('../scripts/main.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=()=>game.modules.get(ID).api;
const as=async(user,fn)=>{const was=game.user;game.user=user;try{return await fn();}finally{game.user=was;}};
const render=(tab,user=gm,setup=()=>{})=>as(user,async()=>{const app=await api().open();app.tab=tab;setup(app);return {app,html:await app._renderHTML()};});


test('api.openTab opens Utilities on the named tab for the GM and canOpenTab says whether it can',async()=>{
 assert.equal(typeof api().openTab,'function');assert.equal(typeof api().canOpenTab,'function');
 await as(gm,async()=>{
  assert.equal(api().canOpenTab('rolls'),true);assert.equal(api().canOpenTab('inventory'),false,'the stash is the Party Fund\'s now');assert.equal(api().canOpenTab('nope'),false);assert.equal(api().canOpenTab(),false);
  const app=await api().openTab('rolls');
  assert.equal(app.tab,'rolls');assert.match(await app._renderHTML(),/id="agu-tab-rolls"[^>]*aria-selected="true"/);
  const again=await api().openTab('conditions');assert.equal(again,app,'reuses the open window');assert.equal(app.tab,'conditions');
  await assert.rejects(api().openTab('inventory'),/no inventory tab/);
 });
});
test('api.openTab is GM only, enforced in the API, and refuses unknown tabs',async()=>{
 await as(alice,async()=>{
  assert.equal(api().canOpenTab('rolls'),false);
  await assert.rejects(api().openTab('rolls'),/GM only/);
 });
 await as(gm,async()=>{await assert.rejects(api().openTab('bogus'),/no bogus tab/);await assert.rejects(api().openTab(),/no undefined tab/);});
});
