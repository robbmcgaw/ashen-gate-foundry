// 0.33.2: the Game Journal socket messages are addressed (Foundry's `recipients` option) and receivers check the sender.
// Mocked sockets and users: proves the addressing and sender checks in code, not what The Forge's socket delivers.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createJournalStore} from '../scripts/journal-store.mjs';

const MOD='ashen-gate-quest-manager',CH=`module.${MOD}`;
globalThis.game??={user:null};
function setup({gm2=false,gmActive=true}={}){
 const users=[{id:'gm',name:'GM',isGM:true,active:gmActive},{id:'gm2',name:'GM2',isGM:true,active:gm2},{id:'alice',name:'Alice',isGM:false,active:true},{id:'bob',name:'Bob',isGM:false,active:true}];
 users.get=id=>users.find(u=>u.id===id);
 const sent=[],state={me:'gm'};
 const mk=(id,isPrimary)=>createJournalStore({moduleId:MOD,users:()=>users,me:()=>users.get(id),entries:()=>[],createEntry:async()=>{throw new Error('create ran');},folderId:async()=>null,
  access:()=>true,hubShown:()=>true,nextNumberSetting:()=>1,setNextNumber:async()=>{},isPrimaryGM:()=>isPrimary,socket:{emit:(ch,msg,opts)=>sent.push({ch,msg,opts}),on:()=>{}},
  now:()=>Date.UTC(2026,10,3),timeout:40,randomId:()=>`r-${id}`});
 return {users,sent,state,gm:mk('gm',true),alice:mk('alice',false),bob:mk('bob',false)};
}
const quiet=fn=>async()=>{const w=console.warn;console.warn=()=>{};try{await fn();}finally{console.warn=w;}};

test('a player request goes to the active GM ids only',async()=>{
 const w=setup({gm2:true});
 const p=w.alice.create({name:'x'}).catch(e=>e);
 assert.equal(w.sent.length,1);
 assert.equal(w.sent[0].ch,CH);assert.equal(w.sent[0].msg.type,'journal-request');
 assert.deepEqual(w.sent[0].opts,{recipients:['gm','gm2']});
 assert.match((await p).message,/did not answer/);
 const w2=setup({gm2:false});w2.alice.rename('SESSION-001',{name:'y'}).catch(()=>{});
 assert.deepEqual(w2.sent[0].opts,{recipients:['gm']},'an inactive GM is not addressed');
});

test('no GM connected: the existing message, nothing is sent',async()=>{
 const w=setup({gmActive:false});
 await assert.rejects(w.alice.create({}),/A GM must be connected to start a new session/);
 await assert.rejects(w.alice.rename('SESSION-001',{name:'y'}),/A GM must be connected to rename/);
 assert.equal(w.sent.length,0);
});

test('the receipt (it carries the session id) goes to the requester only, for success and refusal',quiet(async()=>{
 const w=setup();
 await w.gm.onSocket({type:'journal-request',requestId:'a',userId:'alice',op:'bogus'},'alice');          // refused
 await w.gm.onSocket({type:'journal-request',requestId:'b',userId:'alice',op:'create'},'bob');            // sender is not the user named
 await w.gm.onSocket({type:'journal-request',requestId:'c',userId:'alice',op:'create'});                  // Foundry named no sender
 assert.deepEqual(w.sent.map(s=>[s.msg.type,s.msg.requestId,s.msg.ok,s.opts]),['a','b','c'].map(id=>['journal-receipt',id,false,{recipients:['alice']}]));
 assert.match(w.sent[1].msg.message,/sender mismatch/);
 // A non-primary GM client and a player client answer nothing.
 const w2=setup();
 await w2.alice.onSocket({type:'journal-request',requestId:'z',userId:'bob',op:'create'},'bob');
 assert.equal(w2.sent.length,0);
}));

test('a receipt is accepted only from a GM sender',quiet(async()=>{
 const w=setup({gm2:true});
 let out=null;const p=w.alice.create({name:'x'}).then(v=>{out={ok:v};},e=>{out={err:e.message};});
 const receipt={type:'journal-receipt',requestId:'r-alice',userId:'alice',ok:true,message:'',sessionId:'SESSION-009'};
 await w.alice.onSocket(receipt,'bob');           // another player forges it
 await w.alice.onSocket(receipt,'alice');         // the requester is not a GM
 await w.alice.onSocket(receipt);                 // no sender named
 await w.alice.onSocket(receipt,'ghost');         // unknown sender
 await new Promise(r=>setTimeout(r,0));assert.equal(out,null,'none of the forged receipts settled the request');
 await w.alice.onSocket({...receipt,userId:'bob'},'gm');   // a GM's receipt for someone else: ignored
 await new Promise(r=>setTimeout(r,0));assert.equal(out,null);
 await w.alice.onSocket(receipt,'gm2');
 await p;assert.deepEqual(out,{ok:'SESSION-009'});
}));

test('every .emit( in the module scripts carries recipients (journal-store.mjs through its helper)',()=>{
 const dir=new URL('../scripts/',import.meta.url),bad=[];
 for(const f of fs.readdirSync(dir).filter(n=>n.endsWith('.mjs')))
  for(const line of fs.readFileSync(new URL(f,dir),'utf8').split('\n'))
   if(/\.emit\(/.test(line)&&!/^\s*(\/\/|\*)/.test(line)&&!line.includes('recipients'))bad.push([f,line.trim().slice(0,80)]);
 assert.deepEqual(bad,[]);
});
