// 0.21.5 Only the primary GM creates the private vault and migrates on load; another connected GM only loads it.
// MOCKED Foundry globals: proves the load wiring, not live Forge with two GM clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyOperation} from '../js/logic.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version;

const hooks={once:{},on:{}};
const toasts=[];
const gm={id:'gm',isGM:true,active:true,name:'GM'},cogm={id:'gm2',isGM:true,active:true,name:'Co-GM'};
const player={id:'p1',isGM:false,active:true,name:'P'};
const active=applyOperation(emptyState(),gm,'activate',{hq_ref:'HQ-TEST-001',location_ref:'LOC-TEST-001',campaign_key:'test',guild_key:'primary'});
const settings=new Map([['ashen-gate-headquarters.playerAccessEnabled',true],['ashen-gate-headquarters.state',active],['ashen-gate-headquarters.privateStateDocumentId','']]);
let settingWrites=0;
globalThis.foundry={applications:{api:{
 ApplicationV2:class{constructor(o){this.options=o;}render(){}close(){}},
 HandlebarsApplicationMixin:B=>class extends B{},
 DialogV2:{wait:async()=>null,prompt:async()=>{}}
}}};
globalThis.Hooks={once:(k,f)=>{hooks.once[k]=f;},on:(k,f)=>{(hooks.on[k]??=[]).push(f);return k;},off:()=>{}};
globalThis.ui={notifications:{warn:m=>toasts.push(['warn',m]),info:m=>toasts.push(['info',m]),error:m=>toasts.push(['error',m])}};
globalThis.document={querySelectorAll:()=>[]};
const mod={id:'ashen-gate-headquarters',version:MODULE_VERSION};
const journals=[];
const users=Object.assign(new Map([['gm',gm],['gm2',cogm],['p1',player]]),{activeGM:gm});
users.find=fn=>[...users.values()].find(fn);
globalThis.game={user:cogm,users,modules:{get:()=>mod},
 settings:{register:()=>{},registerMenu:()=>{},get:(m,k)=>structuredClone(settings.get(`${m}.${k}`)),set:async(m,k,v)=>{settingWrites++;settings.set(`${m}.${k}`,structuredClone(v));}},
 keybindings:{register:()=>{}},journal:{get contents(){return journals;},get:id=>journals.find(j=>j.id===id)},items:{contents:[]},actors:{contents:[]},folders:[]};
let n=0;
globalThis.JournalEntry={create:async d=>{const doc={id:`vault${++n}`,...structuredClone(d),getFlag:(ns,k)=>doc.flags[ns]?.[k],update:async()=>{}};journals.push(doc);return doc;}};
const logs={warn:[],error:[]};
console.warn=(...a)=>logs.warn.push(a);
console.error=(...a)=>logs.error.push(a);
await import('../js/main.mjs');
hooks.once.init();
const tick=()=>new Promise(r=>setTimeout(r,0));

test('a second GM client creates nothing and writes no setting when no vault exists; it notes it quietly',async()=>{
 settingWrites=0;
 await hooks.once.ready();await tick();
 assert.equal(journals.length,0,'no vault created by the non-primary GM');
 assert.equal(settingWrites,0,'no setting written');
 assert.equal(logs.error.length,0);assert.equal(toasts.filter(t=>t[0]==='error').length,0);
 assert.equal(logs.warn.filter(w=>/primary GM has not created/.test(w[0])).length,1);
});

test('the primary GM creates the vault; a second GM then loads it without writing',async()=>{
 game.user=gm;
 await hooks.once.ready();await tick();
 assert.equal(journals.length,1,'primary GM created one vault');
 game.user=cogm;settingWrites=0;
 await hooks.once.ready();await tick();
 assert.equal(journals.length,1,'still one vault');
 assert.equal(settingWrites,0,'the second GM writes nothing on load');
 assert.equal(logs.error.length,0);
});

test('with no activeGM reported, the first connected GM is treated as primary',async()=>{
 journals.length=0;settings.set('ashen-gate-headquarters.privateStateDocumentId','');
 delete users.activeGM;game.user=cogm;
 await hooks.once.ready();await tick();
 assert.equal(journals.length,0,'gm (listed first) is primary, so gm2 creates nothing');
 game.user=gm;await hooks.once.ready();await tick();
 assert.equal(journals.length,1);
});
