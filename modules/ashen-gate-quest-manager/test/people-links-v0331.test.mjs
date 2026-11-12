// 0.33.1 NPC link pickers read Codex's People first, then Manager's api.codex only when it answers an array. Mocked: proves logic, not the live UI.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {npcRecords,npcSourceList,linkOptions} from '../scripts/quest-links.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const person=(id,name,role)=>({id,name,fields:[{key:'role',label:'Role',value:role},{key:'wants',value:'x'}]});
const PEOPLE=[person('NPC-TEST-ALDER','[TEST] Alder','Warden'),person('NPC-TEST-BRIN','[TEST] Brin','Smith')];
const MGR=[{id:'NPC-TEST-MGR',name:'[TEST] Mgr person',role:'Clerk'}];

test('People present: its list wins and the role comes from fields',()=>{
 let mgrCalled=false;
 const list=npcSourceList({people:{list:()=>PEOPLE},codex:{list:()=>{mgrCalled=true;return MGR;}}});
 assert.equal(mgrCalled,false);
 assert.deepEqual(npcRecords(list),[{value:'NPC-TEST-ALDER',label:'[TEST] Alder',kind:'npc',hint:'Warden'},{value:'NPC-TEST-BRIN',label:'[TEST] Brin',kind:'npc',hint:'Smith'}]);
 assert.equal(linkOptions('giver',npcRecords(list),{gm:true}).length,2);
});

test('People absent: Manager\'s array list still feeds the pickers (plain role)',()=>{
 assert.deepEqual(npcRecords(npcSourceList({people:undefined,codex:{list:()=>MGR}})),[{value:'NPC-TEST-MGR',label:'[TEST] Mgr person',kind:'npc',hint:'Clerk'}]);
 assert.deepEqual(npcRecords(npcSourceList({people:{},codex:{list:()=>MGR}})).length,1,'api.people without list is skipped');
});

test('People throws or answers a non-array: falls back to Manager when that gives an array',()=>{
 assert.equal(npcSourceList({people:{list:()=>{throw new Error('Only the GM can do that.');}},codex:{list:()=>MGR}}),MGR);
 assert.equal(npcSourceList({people:{list:()=>({ok:false})},codex:{list:()=>MGR}}),MGR);
});

test('Manager forwarder object ({ok:false,message}) never throws and counts as unavailable',()=>{
 const fwd={list:()=>({ok:false,message:'NPC Codex moved to Codex > People: enable Ashen Gate | Codex.'})};
 assert.equal(npcSourceList({codex:fwd}),null);
 assert.equal(npcSourceList({people:fwd,codex:fwd}),null);
 assert.doesNotThrow(()=>npcRecords({ok:false,message:'x'}));
 assert.deepEqual(npcRecords({ok:false}),[]);
 assert.deepEqual(npcRecords(null),[]);
});

test('neither available: null, so the giver link stays read-only',()=>{
 assert.equal(npcSourceList({}),null);
 assert.equal(npcSourceList(),null);
 assert.equal(npcSourceList({people:undefined,codex:undefined}),null);
 assert.equal(npcSourceList({codex:{list:()=>{throw new Error('boom');}}}),null);
});

test('GM-only people never reach a player picker: GM-only records stay filtered by linkOptions',()=>{
 const recs=[...npcRecords(PEOPLE),{value:'NPC-X',label:'X',kind:'npc',gm:true}];
 assert.equal(linkOptions('giver',recs,{gm:false}).every(o=>o.value!=='NPC-X'),true);
});

test('version strings and wording',()=>{
 const m=JSON.parse(readFileSync(new URL('../module.json',import.meta.url),'utf8'));
 assert.equal(m.version,MODULE_VERSION);assert.match(m.download,new RegExp(String.raw`ashen-gate-quest-manager-v${MODULE_VERSION_RE}\/ashen-gate-quest-manager\.zip$`));
 const main=readFileSync(new URL('../scripts/main.mjs',import.meta.url),'utf8');
 assert.match(main,new RegExp(String.raw`const VERSION='${MODULE_VERSION_RE}'`));
 assert.doesNotMatch(main,/NPC Codex/);assert.match(main,/People \(in Codex\) is not available/);
});
