// 0.20.0: merchant lists (brief 5). List visibility and Player View page ownership, read-only refusals in the API for buy /
// sell from a list, a service id left in an old list reading as missing, deleting a list, and the markup of the GM and
// player views. (The Bank and the other service code of this file's first version are retired.)
// Mocked Foundry globals: proves the logic and the markup, not the live Foundry UI, sockets or layout.
import test from 'node:test';
import {installPartyFund} from './helpers/fake-party-fund.mjs';
import assert from 'node:assert/strict';
import {ID,normalizeMerchantList,projectMerchantList,entrySummary} from '../scripts/core.mjs';

// ---- Pure helpers ----
test('merchant list record and projection: valid ids only, in order, missing entries left out, city only when given',()=>{
 const l=normalizeMerchantList({id:'MLIST-TEST-TOWN',name:' [TEST] Town ',shopIds:['SHOP-A','SVC-OLD','bad','SHOP-A','MLIST-X'],visible:'yes'});
 assert.deepEqual([l.name,l.shopIds,l.visible],['[TEST] Town',['SHOP-A','SVC-OLD'],false],'a stored SVC id from a retired service is kept as it is');
 assert.throws(()=>normalizeMerchantList({id:'LIST-1',name:'x'}),/MLIST-/);assert.throws(()=>normalizeMerchantList({id:'MLIST-A',name:''}),/needs a name/);
 const views={'SHOP-A':{id:'SHOP-A',lines:[{},{},{}]}};
 const v=projectMerchantList({...l,shopIds:['SVC-OLD','SHOP-GONE','SHOP-A']},{project:id=>views[id]??null});
 assert.deepEqual(v.entries.map(e=>e.id),['SHOP-A']);assert.equal('location' in v,false);
 assert.deepEqual(projectMerchantList(l,{locationName:'[TEST] Town'}).location,{name:'[TEST] Town'});
 assert.deepEqual([entrySummary(views['SHOP-A']),entrySummary({lines:[{}]})],['3 items','1 item']);
});

// ---- Integration through main.mjs ----
const handlers={once:new Map()};const settings=new Map();const hooks=new Map();
globalThis.HTMLElement=class {};
let idn=0;
globalThis.foundry={utils:{randomID:()=>`id${++idn}`},applications:{api:{ApplicationV2:class{constructor(o){this.options=o;this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},alice={id:'alice',name:'Alice',isGM:false,active:true},bob={id:'bob',name:'Bob',isGM:false,active:true};
const users=[gm,alice,bob];users.get=id=>users.find(u=>u.id===id);
const level=(doc,user)=>user.isGM?3:(doc.ownership?.[user.id]??doc.ownership?.default??0);
const LV={NONE:0,LIMITED:1,OBSERVER:2,OWNER:3};
const journals=[];
function mkPage(data,j){const page={...structuredClone(data),id:data._id??`pg${++idn}`,parent:j,testUserPermission:(u,l)=>level(page,u)>=LV[l],
 update:async d=>{Object.assign(page,structuredClone(d));},delete:async()=>{j.pages.splice(j.pages.indexOf(page),1);}};return page;}
globalThis.JournalEntry={create:async d=>{const j={...structuredClone(d),id:`j${++idn}`,pages:[],
 createEmbeddedDocuments:async(type,list)=>{for(const p of list)j.pages.push(mkPage(p,j));},
 updateEmbeddedDocuments:async(type,list)=>{for(const u of list){const p=j.pages.find(x=>x.id===u._id);for(const [k,v] of Object.entries(u)){if(k==='_id')continue;if(k.startsWith('flags.')){const path=k.split('.');let o=p;for(const s of path.slice(0,-1))o=o[s]??={};o[path.at(-1)]=v;}else p[k]=structuredClone(v);}}},
 deleteEmbeddedDocuments:async(type,ids)=>{j.pages=j.pages.filter(p=>!ids.includes(p.id));}};journals.push(j);return j;}};
const fail={update:new Set()};const updates=[];
function mkActor(id,name,{type='character',owners=[],coins={cp:0,sp:0,ep:0,gp:0,pp:0},flags={}}={}){
 const items=[];items.get=x=>items.find(i=>i.id===x);
 const a={id,name,type,documentName:'Actor',uuid:`Actor.${id}`,flags,items,system:{currency:{...coins}},ownership:Object.fromEntries(owners.map(o=>[o,3])),
  getFlag:(ns,k)=>flags?.[ns]?.[k],testUserPermission:(u,l)=>u.isGM||(owners.includes(u.id)&&LV[l]<=3),
  createEmbeddedDocuments:async(type,data)=>{for(const d of data)items.push({...structuredClone(d),id:d._id});return data;},
  deleteEmbeddedDocuments:async(type,ids)=>{for(const x of ids){const i=items.findIndex(it=>it.id===x);if(i>=0)items.splice(i,1);}},
  updateEmbeddedDocuments:async()=>{},
  update:async d=>{if(fail.update.has(id))throw Error('update failed');updates.push({id,d:structuredClone(d)});for(const [k,v] of Object.entries(d)){const c=k.match(/^system\.currency\.(\w+)$/);if(c)a.system.currency[c[1]]=v;}}};
 return a;
}
const kestrel=mkActor('kestrel','[TEST] Kestrel',{owners:['alice'],coins:{cp:245,sp:4,ep:3,gp:7,pp:0}});
const wren=mkActor('wren','[TEST] Wren',{owners:['bob'],coins:{cp:0,sp:0,ep:0,gp:20,pp:0}});
const stash=mkActor('stash','Ashen Gate | Party Stash',{type:'npc',coins:{cp:500,sp:0,ep:0,gp:50,pp:0},flags:{[ID]:{partyStash:true}}});
kestrel.items.push({id:'dag',name:'[TEST] Dagger',type:'weapon',img:'',system:{quantity:1,price:{value:2,denomination:'gp'}},toObject(){return structuredClone({...this,toObject:undefined});}});
const actors=[kestrel,wren,stash];actors.get=id=>actors.find(a=>a.id===id);
const chat=[];globalThis.ChatMessage={create:async d=>{chat.push(d);return d;},getSpeaker:()=>({})};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0,OBSERVER:2}};
globalThis.fromUuid=async()=>null;
const modules=new Map([[ID,{id:ID,active:true,version:'0.20.0'}]]);
let locs=[{id:'LOC-TEST-TOWN',name:'[TEST] Testford',revealed:false,published:null}];
modules.set('ashen-gate-locations',{active:true,api:{listLocations:({revealedOnly}={})=>locs.filter(l=>!revealedOnly||l.revealed)}});
const sent=[];let socketFn=null;
globalThis.game={user:gm,users,actors,journal:journals,items:[],time:{worldTime:0},modules,tables:[],messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,o)=>settings.set(`${ns}.${key}`,{value:o.default,onChange:o.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}},
 socket:{emit:(name,msg)=>sent.push(msg),on:(name,fn)=>{socketFn=fn;}}};
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[],Item:{typeLabels:{loot:'Loot',weapon:'Weapon'}}};
const notes=[];globalThis.ui={notifications:{info:m=>notes.push(['info',m]),warn:m=>notes.push(['warn',m]),error:m=>notes.push(['error',m])}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>{if(!hooks.has(k))hooks.set(k,[]);hooks.get(k).push(fn);},off:()=>{},callAll:(k,...a)=>(hooks.get(k)??[]).forEach(f=>f(...a))};
const pf=installPartyFund({modules,getStash:()=>[...actors].find(a=>a.id==='stash')});
await import('../scripts/main.mjs');
const trade=await import('../scripts/shop-buy.mjs');
const sellMod=await import('../scripts/shop-sell.mjs');
const gmView=await import('../scripts/shops.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=game.modules.get(ID).api.shops;
const as=async(user,fn)=>{const was=game.user;game.user=user;try{return await fn();}finally{game.user=was;}};
const set=(k,v)=>game.settings.set(ID,k,v);
const viewJ=()=>journals.find(j=>j.flags?.[ID]?.store==='shops-player');
const gmJ=()=>journals.find(j=>j.flags?.[ID]?.store==='shops-gm');
const listPage=id=>viewJ()?.pages.find(p=>p.flags?.[ID]?.listId===id);
const history=()=>pf.log;
/** A player's request through the socket: the player asks, the GM client carries it out, the receipt comes back. */
async function viaGM(user,call,type,exec){
 sent.length=0;
 const p=as(user,call);p.catch(()=>{});
 await new Promise(r=>setTimeout(r,0));
 const msg=sent.find(m=>m.type===type);if(!msg)return p;
 let ok=false,message='';try{message=await as(gm,()=>exec(msg,user));ok=true;}catch(e){message=e.message;}
 await as(user,()=>socketFn({type:'receipt',requestId:msg.requestId,userId:user.id,ok,message}));
 return p;
}
let KETTLE,ANVIL,LIST;
const OLD='SVC-TEST-COUNTING-HOUSE';
test('setup: two shops and a merchant list (hidden by default); every list call is GM only',async()=>{
 KETTLE=(await api.create({name:'[TEST] Kettle',merchant:{name:'[TEST] Brin'},buys:{enabled:true},lines:[{lineId:'ln_rope',priceCp:100,priceCoin:'gp',item:{name:'Rope',type:'loot',system:{quantity:1}}},{lineId:'ln_gm',priceCp:5,hidden:true,item:{name:'[TEST] Secret Crate',system:{}}}]})).id;
 ANVIL=(await api.create({name:'[TEST] Anvil',gmNotes:'GM only text.',lines:[]})).id;
 // an older world's list may still name the retired service
 const l=await api.merchants.save({name:'[TEST] Testford merchants',locationId:'LOC-TEST-TOWN',shopIds:[KETTLE,OLD,ANVIL]});LIST=l.id;
 assert.deepEqual([LIST,l.visible,l.shopIds],['MLIST-TEST-TESTFORD-MERCHANTS',false,[KETTLE,OLD,ANVIL]]);
 assert.equal(viewJ(),undefined,'a hidden list writes nothing for players');
 await set('playerAccessEnabled',true);await set('shopsEnabled',true);pf.enabled=true;
 for(const c of [()=>api.merchants.list(),()=>api.merchants.save({name:'x'}),()=>api.merchants.setVisible(LIST,true),()=>api.merchants.delete(LIST,{confirm:true})])
  await as(alice,()=>assert.rejects(async()=>c(),/^Error: GM only\.$/));
 assert.equal(gmJ().ownership.default,0,'lists live in the GM-only journal');
});
test('show a list: one Player View page every player can read, holding projections only (no GM data, no hidden lines, no retired service); hide removes it',async()=>{
 await api.merchants.setVisible(LIST,true);
 const p=listPage(LIST);assert.ok(p);assert.deepEqual(p.ownership,{default:2,alice:2,bob:2});
 const text=p.flags[ID].listView;
 for(const leak of ['GM only text','Secret Crate','LOC-TEST','presented','costCp','retiredIds',OLD])assert.equal(text.includes(leak),false,leak);
 const v=JSON.parse(text);assert.deepEqual(v.entries.map(e=>e.id),[KETTLE,ANVIL],'the retired service id is left out for players');assert.equal('location' in v,false,'the city stays hidden until revealed');
 await as(alice,()=>assert.deepEqual(api.browse().map(l=>l.id),[LIST]));
 await as(alice,()=>assert.deepEqual(api.forMe(),[],'browsing is not presenting'));
 locs=[{id:'LOC-TEST-TOWN',name:'[TEST] Testford',revealed:true,published:{name:'[TEST] Testford'}}];await trade.syncPlayerView();
 assert.deepEqual(JSON.parse(listPage(LIST).flags[ID].listView).location,{name:'[TEST] Testford'});
 await api.merchants.setVisible(LIST,false);assert.equal(listPage(LIST),undefined);
 await as(alice,()=>assert.deepEqual(api.browse(),[]));
 await set('shopsEnabled',false);await as(alice,()=>assert.throws(()=>api.browse(),/The GM has turned shops off/));await set('shopsEnabled',true);
 await api.merchants.setVisible(LIST,true);
});
test('read only: buying or selling from a list is refused in the API and on the GM client; nothing changes',async()=>{
 const coins=structuredClone(kestrel.system.currency),n=kestrel.items.length;
 const rev=api.get(KETTLE).rev;
 await as(alice,()=>assert.equal(api.quote({shopId:KETTLE,lineId:'ln_rope',quantity:1,actorId:'kestrel',payFrom:'actor',rev}).reason,'This shop is not open for you.'));
 await as(alice,()=>assert.rejects(()=>api.buy({shopId:KETTLE,lineId:'ln_rope',quantity:1,actorId:'kestrel',payFrom:'actor',rev}),/This shop is not open for you/));
 await assert.rejects(()=>trade.executeBuy({requestId:'b1',shopId:KETTLE,lineId:'ln_rope',quantity:1,actorId:'kestrel',payFrom:'actor',rev},alice),/This shop is not open for you/);
 await as(alice,()=>assert.rejects(()=>api.sell({shopId:KETTLE,itemId:'dag',actorId:'kestrel',quantity:1,payTo:'actor',rev}),/This shop is not open for you/));
 await assert.rejects(()=>sellMod.executeSell({requestId:'s1',shopId:KETTLE,itemId:'dag',actorId:'kestrel',quantity:1,payTo:'actor',rev},alice),/This shop is not open for you/);
 assert.deepEqual(kestrel.system.currency,coins);assert.equal(kestrel.items.length,n);
});
test('present one shop to one player: the second player sees it only read only, and is refused on the GM client',async()=>{
 await api.present(ANVIL,{mode:'users',userIds:['alice']});
 const page=viewJ().pages.find(p=>p.flags?.[ID]?.shopId===ANVIL);assert.deepEqual(page.ownership,{default:0,alice:2,bob:0});
 assert.equal(page.flags[ID].shopView.includes('GM only text'),false);
 await as(alice,()=>assert.deepEqual(api.forMe().map(v=>v.id),[ANVIL]));
 await as(bob,()=>assert.deepEqual(api.forMe(),[]));
 await as(bob,()=>assert.equal(trade.browseViewOf(ANVIL)?.id,ANVIL,'bob can still look inside from the list'));
 await assert.rejects(()=>trade.executeBuy({requestId:'b2',shopId:ANVIL,lineId:'none',quantity:1,actorId:'wren',payFrom:'actor',rev:0},bob),/This shop is not open for you/);
 assert.deepEqual(api.presented().map(p=>p.id),[ANVIL]);
});
test('an old list entry for a retired service reads as missing for the GM, can be taken off, and the stored service page is left alone',async()=>{
 const j=gmJ();
 await j.createEmbeddedDocuments('JournalEntryPage',[{name:'[TEST] Counting House',type:'text',flags:{[ID]:{service:{schema:'ag-utilities-service/1',id:OLD,kind:'service',name:'[TEST] Counting House',service:{type:'bank',settings:{feePercent:0}},presented:null,rev:0}}}}]);
 const before=JSON.stringify(j.pages.find(p=>p.flags?.[ID]?.service).flags);
 const e=api.merchants.entries(LIST).find(x=>x.id===OLD);
 assert.deepEqual([e.name,e.canOpen,e.reason],['Missing shop',false,'Missing (deleted or retired)']);
 const html=gmView.shopsView({shopSub:'lists'});assert.doesNotMatch(html,/Bank|Counting House/);
 await api.merchants.save({id:LIST,name:'[TEST] Testford merchants',locationId:'LOC-TEST-TOWN',shopIds:[KETTLE,ANVIL]});
 assert.deepEqual(api.merchants.get(LIST).shopIds,[KETTLE,ANVIL]);
 assert.equal(JSON.stringify(j.pages.find(p=>p.flags?.[ID]?.service).flags),before,'never deleted or rewritten');
});
test('GM views: Shops list without any Bank or service entry; Merchant lists cards; kit parts, no title attributes',async()=>{
 const list=gmView.shopsView({shopSub:'list',shopSearch:'',shopSort:'name'});
 assert.match(list,/2 shops</);assert.doesNotMatch(list,/shop-new-service|Bank|services/);
 const cards=gmView.shopsView({shopSub:'lists'});
 assert.match(cards,/class="ag-card-grid"/);assert.match(cards,/Shared with: <span class="ag-badge ag-badge--ok">[\s\S]*?Whole party/);assert.match(cards,/data-mlist-open="MLIST-TEST-TESTFORD-MERCHANTS" data-entry="/);assert.match(cards,/data-action="mlist-new"/);
 const foot=gmView.shopsFooter({shopSub:'lists',listDraft:{id:null,name:'',shopIds:[]}});assert.match(foot,/mlist-cancel[\s\S]*mlist-save/);
 for(const h of [list,cards])assert.equal(/<button[^>]*\stitle=/.test(h),false);
});
test('player views: Merchant list sub-tab marks entries Open only when presented; a read-only window disables Buy',async()=>{
 const lists=await as(alice,()=>trade.playerShopsView({playerShopSub:'lists'}));
 assert.match(lists,/role="tab" id="agm-pshops-tab-lists" data-tab="lists"[^>]*aria-selected="true"[^>]*>Merchant lists<\/button>/);assert.match(lists,/Look inside/);
 assert.match(lists,/\[TEST\] Anvil[\s\S]*?0 items[\s\S]*?ag-badge--ok[^>]*>[^<]*<i[^>]*><\/i> Open/);
 assert.equal((lists.match(/ Open<\/span>/g)??[]).length,1,'only the presented entry is marked Open');
 assert.doesNotMatch(lists,/Bank|Counting House/);
 await api.merchants.setVisible(LIST,false);const empty=await as(bob,()=>trade.playerShopsView({playerShopSub:'lists'}));await api.merchants.setVisible(LIST,true);
 assert.match(empty,/Your GM hasn&#39;t shared a merchant list\./);
 const shopRO=await as(bob,()=>trade.shopViewHTML(trade.browseViewOf(KETTLE),{readOnly:true}));
 assert.match(shopRO,/Browsing only/);assert.match(shopRO,/Ask the GM to open this/);assert.match(shopRO,/data-action="shop-buy" disabled/);assert.equal(shopRO.includes('data-shop-mode'),false,'no Sell from a list');
 for(const h of [lists,shopRO])assert.equal(/<button[^>]*\stitle=/.test(h),false);
});
test('deleting: a list needs confirm and leaves its shops; its id is retired',async()=>{
 await assert.rejects(()=>api.merchants.delete(LIST),/confirm: true/);
 await api.merchants.delete(LIST,{confirm:true});
 assert.equal(listPage(LIST),undefined);assert.ok(api.get(KETTLE),'shops stay');
 await assert.rejects(()=>api.merchants.save({id:LIST,name:'again'}),/already used/);
});
