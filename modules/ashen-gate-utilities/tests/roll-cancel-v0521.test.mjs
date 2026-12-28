// 0.52.1: closing the dnd5e roll dialog is not an error. Mocked Foundry globals: proves the handler's outcome,
// not the live dnd5e dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';

const handlers={once:new Map(),on:new Map()};
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(){this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},player={id:'p1',name:'P1',isGM:false,active:true};
const settings=new Map();
let rollResult=null;const rollCalls=[];
const actor={id:'pc1',name:'[TEST] Ash',type:'character',getFlag:()=>null,statuses:new Set(),items:[],testUserPermission:u=>u.id==='p1',
  async rollSkill(o){rollCalls.push(o);return rollResult;}};
const actors=[actor];actors.get=id=>actors.find(a=>a.id===id);
const users=[gm,player];users.get=id=>users.find(u=>u.id===id);
globalThis.game={user:gm,users,actors:Object.assign(actors,{party:{name:'[TEST] Party',system:{members:[{actor}]}}}),tables:[],messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,opts)=>settings.set(`${ns}.${key}`,{value:opts.default,onChange:opts.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);return v;}},
 modules:new Map([[ID,{id:ID,api:{},active:true}]])};
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[]};
const notes=[];globalThis.ui={actors:null,notifications:{info:m=>notes.push(['info',m]),warn:m=>notes.push(['warn',m]),error:m=>notes.push(['error',m])}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>{handlers.on.set(k,fn);return 1;},off:()=>{}};
globalThis.ChatMessage={create:async m=>m,getSpeaker:()=>({})};
await import('../scripts/main.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=()=>game.modules.get(ID).api;

test('a player who closes the roll dialog gets no error and nothing is counted',async()=>{
 game.user=gm;await game.settings.set(ID,'playerAccessEnabled',true);
 const out=await api().rolls.open({skills:['ath'],mode:'individual',dc:12,actorIds:['pc1'],title:'[TEST] Cancel'});
 const startForm={querySelectorAll(q){if(q.includes('agu-mode'))return [{value:'individual'}];if(q.includes('participant'))return [{value:'pc1'}];if(q.includes('agu-skill'))return [{value:'ath'}];return [];},
  querySelector(q){return {'#agu-title':{value:'[TEST] Cancel'},'#agu-dc':{value:'12'},'#agu-roll-count':{value:'1'}}[q]??null;}};
 await out.app.handle('start',{disabled:false},startForm);
 const before=structuredClone(game.settings.get(ID,'activeSession'));
 game.user=player;notes.length=0;rollResult=null; // dnd5e returns nothing when the dialog is closed
 const root={querySelector:q=>({'#agu-roll-actor':{value:'pc1'},'#agu-roll-skill':{value:'ath'},'#agu-roll-mode':{value:'0'}}[q]??null)};
 await out.app.handle('roll',{disabled:false},root); // must resolve, not throw
 assert.equal(rollCalls.length,1,'the native roll was asked for');
 assert.deepEqual(notes,[],'no toast of any kind');
 assert.deepEqual(game.settings.get(ID,'activeSession'),before,'no contribution recorded');
 game.user=gm;
});
