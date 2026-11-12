// 0.18.1 Every socket message Cinders emits is addressed with `recipients`, and receivers check who sent what. Mocked Foundry: this proves our
// addressing and checks, not that Foundry honours `recipients` live.
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createCinders} from '../scripts/cinder-runtime.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const gm={id:'gm',name:'Robb',isGM:true,active:true},gm2={id:'gm2',name:'Co-GM',isGM:true,active:true};
const p1={id:'p1',name:'Pat',isGM:false,active:true},p2={id:'p2',name:'Quinn',isGM:false,active:true};
const users=[gm,gm2,p1,p2];const emitted=[];
const setUsers=me=>{globalThis.game={user:me,users:{contents:users,get:id=>users.find(u=>u.id===id),get activeGM(){return users.find(u=>u.isGM&&u.active)??null;}},
  actors:{contents:[],get:()=>null},settings:{get:()=>1},socket:{emit:(...a)=>emitted.push(a),on(){}}};emitted.length=0;};
globalThis.foundry={utils:{randomID:()=>Math.random().toString(36).slice(2)}};
const cinders=createCinders({module:'ashen-gate-cinders',socket:'module.ashen-gate-cinders',strain:{},escape:x=>x,trees:()=>({status:'off',message:'x'}),blocked:()=>null,playerAccess:()=>true,lookup:()=>null,pushOffer:()=>false,offerPush:()=>{}});
const actor={id:'a1',isOwner:true,items:[],flags:{},testUserPermission:()=>true};
const push=()=>cinders.api.push(actor,'power','mode');

test('a request goes to the active GM clients only',async()=>{
  setUsers(p1);gm2.active=false;const pending=push().catch(e=>e.message);
  assert.equal(emitted.length,1);const[channel,msg,opts]=emitted[0];
  assert.equal(channel,'module.ashen-gate-cinders');assert.equal(msg.type,'cinder-push');assert.deepEqual(opts,{recipients:['gm']});
  gm2.active=true;const q=push().catch(()=>{});assert.deepEqual(emitted.at(-1)[2],{recipients:['gm','gm2']});
  emitted.length=0;void pending;void q;
});
test('no GM connected: the refusal stays and nothing is sent',async()=>{
  setUsers(p1);gm.active=false;gm2.active=false;
  await assert.rejects(push(),/A GM must be logged in/);assert.equal(emitted.length,0);gm.active=true;gm2.active=true;
});
test('emitTo sends nothing to an empty list and de-duplicates',()=>{
  setUsers(gm);assert.equal(cinders.emitTo({type:'t'},[]),false);assert.equal(cinders.emitTo({type:'t'},[undefined,'']),false);assert.equal(emitted.length,0);
  assert.equal(cinders.emitTo({type:'t'},['a','a','b']),true);assert.deepEqual(emitted[0][2],{recipients:['a','b']});
});
test('the cinder-result goes to the requester only; a request whose sender is not the claimed user is dropped; a player client never answers',async()=>{
  setUsers(gm);
  await cinders.onSocket({type:'cinder-push',requestId:'r1',userId:'p1',actorId:'nope',powerId:'x',modeId:'y'},'p1');
  assert.equal(emitted.length,1);assert.equal(emitted[0][1].type,'cinder-result');assert.equal(emitted[0][1].ok,false);assert.deepEqual(emitted[0][2],{recipients:['p1']});
  emitted.length=0;await cinders.onSocket({type:'cinder-push',requestId:'r2',userId:'p1',actorId:'nope'},'p2');await cinders.onSocket({type:'cinder-push',requestId:'r3',userId:'p1',actorId:'nope'});
  assert.equal(emitted.length,0,'claimed user is not the sender (or no sender): nothing happens');
  setUsers(p1);await cinders.onSocket({type:'cinder-push',requestId:'r4',userId:'p2',actorId:'nope'},'p2');assert.equal(emitted.length,0);
});
test('a result from a non-GM sender (or none) is ignored; one from a GM settles the request',async()=>{
  setUsers(p1);let settled=null;const p=push().then(v=>{settled={ok:v};},e=>{settled={err:e.message};});
  const{requestId}=emitted[0][1];
  for(const s of['p2','p1',undefined])await cinders.onSocket({type:'cinder-result',requestId,userId:'p1',ok:true,result:null},s);
  await new Promise(r=>setTimeout(r,5));assert.equal(settled,null,'not accepted from a player or an unsigned message');
  await cinders.onSocket({type:'cinder-result',requestId,userId:'p1',ok:false,message:'real'},'gm2');await p;
  assert.deepEqual(settled,{err:'real'});
});
test('audit: the only socket emit in Cinders is inside emitTo and it names recipients; message types are exactly these',()=>{
  const dir=new URL('../scripts/',import.meta.url);const found=[];
  for(const f of readdirSync(dir).filter(x=>x.endsWith('.mjs')))for(const m of readFileSync(new URL(f,dir),'utf8').matchAll(/socket\??\.emit\??\.?\(([^;]*)/g))found.push({f,text:m[1]});
  assert.deepEqual(found.map(x=>x.f),['cinder-runtime.mjs']);assert.match(found[0].text,/recipients/);
  const src=readFileSync(new URL('cinder-runtime.mjs',dir),'utf8');const types=new Set();
  for(const m of src.matchAll(/emitTo\(\{type:'([a-z-]+)'/g))types.add(m[1]);if(/emitTo\(\{type,requestId/.test(src))types.add('(requests: cinder-push, cinder-use, cinder-socket)');
  assert.deepEqual([...types].sort(),['(requests: cinder-push, cinder-use, cinder-socket)','cinder-result']);
});
test('version 0.18.1, docs',()=>{
  const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');const m=JSON.parse(read('../module.json'));
  assert.equal(m.version,MODULE_VERSION);assert.match(m.download,new RegExp(String.raw`ashen-gate-cinders-v${MODULE_VERSION_RE}\/ashen-gate-cinders\.zip$`));
  assert.match(read('../scripts/main.mjs'),new RegExp(String.raw`VERSION='${MODULE_VERSION_RE}'`));assert.match(read('../CHANGELOG.md'),new RegExp(String.raw`^## ${MODULE_VERSION_RE}`));assert.ok(read('../README.md').includes('Socket messages'));
});
