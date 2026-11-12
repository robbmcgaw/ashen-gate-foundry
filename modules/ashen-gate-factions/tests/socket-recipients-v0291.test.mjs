/** 0.29.1: every socket message Renown emits is addressed with `recipients`, and receivers check who sent what. In-memory Foundry-shaped test: proves our addressing and checks, not that Foundry honours `recipients` live. */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {makeFaction,blankStanding,adjustStanding} from '../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');
let checks=0;const test=(v,msg)=>{assert.ok(v,msg);checks++;};
const hooks=new Map(),socketHandlers=new Map(),emitted=[];
globalThis.Hooks={on:(name,fn)=>hooks.set(name,fn),once:(name,fn)=>hooks.set(name,fn)};
globalThis.HTMLElement=class{};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0,OBSERVER:2,OWNER:3}};
class V2{async render(){this.rendered=true;return this;}async close(){this.rendered=false;this.closed=true;return this;}async _prepareContext(){return{};}async _onRender(){}}
let ctr=1;
globalThis.foundry={applications:{api:{ApplicationV2:V2,HandlebarsApplicationMixin:C=>C}},utils:{randomID:()=>String(ctr++).padStart(24,'A')}};
const journal=[];journal.get=id=>journal.find(d=>d.id===id);
const folders=[];let folderCreates=0;
globalThis.Folder={create:async data=>{folderCreates++;const f={id:'F'+folderCreates,name:data.name,type:data.type,folder:data.folder??null,flags:structuredClone(data.flags??{}),getFlag(mod,key){return this.flags[mod]?.[key]}};folders.push(f);return f;}};

let count=0;
function makeDoc(data){const doc={id:'J'+(++count),name:data.name,folder:data.folder??null,flags:structuredClone(data.flags??{}),ownership:structuredClone(data.ownership??{default:0}),
  getFlag(mod,key){return this.flags[mod]?.[key]},
  async setFlag(mod,key,val){this.flags[mod]??={};this.flags[mod][key]=structuredClone(val);return this;},
  async update(p){if(p.name!==undefined)this.name=p.name;if(p.folder!==undefined)this.folder=p.folder;if(p.ownership)this.ownership=structuredClone(p.ownership);for(const [key,val] of Object.entries(p)){if(!key.startsWith('flags.'))continue;const [,mod,flag]=key.split('.');this.flags[mod]??={};this.flags[mod][flag]=structuredClone(val);}return this;},
  testUserPermission(user,level){return Boolean(user.isGM||(this.ownership[user.id]??this.ownership.default)>=level);}
};journal.push(doc);return doc;}
globalThis.JournalEntry={create:async x=>makeDoc(x),updateDocuments:async rows=>{for(const row of rows){const doc=journal.get(row._id);assert.ok(doc,'update must reference existing Journal');await doc.update(row);}return rows;}};
const gm={id:'gm',name:'GM',isGM:true,active:true},p1={id:'p1',name:'Player One',isGM:false,active:true},p2={id:'p2',name:'Player Two',isGM:false,active:true};
const users=[gm,p1,p2];users.get=id=>users.find(x=>x.id===id);
const makeActor=(id,player)=>({id,name:id,type:'character',ownership:{[player.id]:3},items:[],testUserPermission(user,level){return user.isGM||this.ownership[user.id]>=level;},async createEmbeddedDocuments(type,arr){assert.equal(type,'Item');this.items.push(...arr.map(row=>({...row,getFlag:(mod,key)=>row.flags?.[mod]?.[key]})));return arr;}});
const actor1=makeActor('A1',p1),actor2=makeActor('A2',p2),actors=[actor1,actor2];actors.get=id=>actors.find(x=>x.id===id);
const settings={},settingSpecs={},notify=[];
const mod={api:null};
globalThis.game={user:gm,users,actors,journal,folders,modules:{get:()=>mod},settings:{register:(mod,key,v)=>{settings[key]=v.default;settingSpecs[key]=v;},get:(mod,key)=>settings[key],set:async(mod,key,v)=>settings[key]=v},socket:{on:(id,fn)=>socketHandlers.set(id,fn),emit:(...a)=>emitted.push(a)}};
globalThis.ui={actors:{},notifications:{info:s=>notify.push(s),warn:s=>notify.push(s),error:s=>notify.push('ERROR '+s)}};
globalThis.fromUuid=async uuid=>uuid==='Item.Demo'?{documentName:'Item',name:'Demo Item',toObject:()=>({name:'Demo Item',type:'feat',flags:{}})}:null;
const ns='ashen-gate-factions';
await import('../scripts/module.mjs');hooks.get('init')();hooks.get('ready')();
await new Promise(r=>setTimeout(r,30));
const S=(await import('../scripts/module.mjs')).__socket;
const view1=journal.find(d=>d.getFlag(ns,'playerView')?.user_id==='p1');

// The refresh ping (sent after the GM client projects the player views) goes to the other connected users and carries no data.
const refresh=emitted.filter(e=>e[1]?.type==='refresh');
test(refresh.length>0,'the GM client sent a refresh');
for(const e of refresh){assert.deepEqual(e[1],{type:'refresh'});assert.deepEqual(e[2],{recipients:['p1','p2']});}
test(emitted.every(e=>e[0]===`module.${ns}`&&Array.isArray(e[2]?.recipients)&&e[2].recipients.length>0),'every emit names recipients');

// A request goes to the active GM clients only.
const gm2={id:'gm2',name:'Co-GM',isGM:true,active:true};users.push(gm2);
emitted.length=0;game.user=p1;
const id1=S.sendClientAction({type:'share',factionId:'FACTION-X',userId:'p1',capability:'c'});
test(emitted.length===1&&emitted[0][1].type==='share'&&emitted[0][1].requestId===id1,'one request emitted');
assert.deepEqual(emitted[0][2],{recipients:['gm','gm2']});
gm2.active=false;emitted.length=0;S.sendClientAction({type:'share',factionId:'FACTION-X',userId:'p1',capability:'c'});
assert.deepEqual(emitted[0][2],{recipients:['gm']});

// No GM connected: the existing message stays and nothing is sent.
gm.active=false;emitted.length=0;
assert.throws(()=>S.sendClientAction({type:'share',factionId:'FACTION-X',userId:'p1',capability:'c'}),/An online GM is required/);
test(emitted.length===0,'nothing sent with no GM');gm.active=true;

// emitTo: nothing for an empty list, no duplicates.
emitted.length=0;test(S.emitTo({type:'t'},[])===false&&S.emitTo({type:'t'},[undefined,''])===false&&emitted.length===0,'empty recipient list sends nothing');
test(S.emitTo({type:'t'},['a','a','b'])===true,'sent');assert.deepEqual(emitted[0][2],{recipients:['a','b']});

// GM side: the receipt goes to the requester only, even when the request is refused.
game.user=gm;emitted.length=0;
await S.incoming({type:'share',factionId:'FACTION-X',userId:'p1',capability:'bad',requestId:'r1'},'p1');
const receipts=emitted.filter(e=>e[1].type==='receipt');
test(receipts.length===1&&receipts[0][1].userId==='p1'&&receipts[0][1].ok===false,'a refused request still answers the requester');
assert.deepEqual(receipts[0][2],{recipients:['p1']});
// A request whose claimed user is not the sender (or has no sender) is dropped: nothing is answered.
emitted.length=0;
await S.incoming({type:'share',factionId:'FACTION-X',userId:'p1',capability:'bad',requestId:'r2'},'p2');
await S.incoming({type:'share',factionId:'FACTION-X',userId:'p1',capability:'bad',requestId:'r3'});
test(emitted.length===0,'a request signed by another user, or unsigned, is ignored');
// A player client never handles requests.
game.user=p2;await S.incoming({type:'share',factionId:'FACTION-X',userId:'p1',requestId:'r4'},'p1');test(emitted.length===0,'a player client does not answer requests');

// Receipts: only from a GM sender.
game.user=p1;notify.length=0;
const id2=S.sendClientAction({type:'share',factionId:'FACTION-X',userId:'p1',capability:'c'});
const receipt={type:'receipt',userId:'p1',requestId:id2,ok:true,message:'Discovery shared with party.'};
for(const sender of['p2','p1',undefined,'nobody'])S.clientReceipt(receipt,sender);
test(!notify.includes('Discovery shared with party.'),'a receipt from a player, an unsigned one or an unknown sender is ignored');
S.clientReceipt(receipt,'gm2');
test(notify.includes('Discovery shared with party.'),'a receipt from a GM is accepted');

// A refresh ping from a non-GM is ignored (nothing to render here, but the handler must not throw).
assert.doesNotThrow(()=>socketHandlers.get(`module.${ns}`)({type:'refresh'},'p2'));

// Audit: the only socket emit in Renown is inside emitTo and names recipients; the message types are exactly these.
const dir=new URL('../scripts/',import.meta.url),found=[];
for(const f of readdirSync(dir).filter(x=>x.endsWith('.mjs')))for(const m of readFileSync(new URL(f,dir),'utf8').matchAll(/socket\??\.emit\??\.?\(([^;]*)/g))found.push({f,text:m[1]});
test(found.length===1&&found[0].f==='module.mjs'&&/recipients/.test(found[0].text),'one emit site, with recipients');
const code=readFileSync(new URL('module.mjs',dir),'utf8'),types=new Set();
for(const m of code.matchAll(/emitTo\(\{type:'([a-z]+)'/g))types.add(m[1]);if(/emitTo\(\{\.\.\.message,requestId\}/.test(code))types.add('(requests: request, share)');
assert.deepEqual([...types].sort(),['(requests: request, share)','receipt','refresh']);

// Version and docs.
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8'),manifest=JSON.parse(read('../module.json'));
test(manifest.version===MODULE_VERSION&&manifest.download.endsWith(`/ashen-gate-factions-v${MODULE_VERSION}/ashen-gate-factions.zip`),'version 0.29.1 with its download URL');
test(new RegExp(String.raw`^## ${MODULE_VERSION_RE}`).test(read('../CHANGELOG.md'))&&read('../README.md').includes('Socket messages'),'changelog and README');
console.log(`socket recipients: ${checks} checks`);
