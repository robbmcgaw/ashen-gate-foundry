// 0.22.0: chat cards for purchases and sales (whispered to the player who made it and the GM, never public; a chat
// failure never refuses or rolls back). The Bank service and its log are retired: a service page an older world still
// holds is left alone and never reaches players.
// Mocked Foundry globals: proves the logic and the markup, not the live Foundry UI, chat log or layout.
import test from 'node:test';
import {installPartyFund} from './helpers/fake-party-fund.mjs';
import assert from 'node:assert/strict';
import {ID,tradeCardHTML} from '../scripts/core.mjs';

// 0.24.0: money in a card is coin chips; `plain` reads the card without the chip markup.
const plain=h=>String(h).replace(/<span class="agm-coin__icon"[^>]*>.<\/span>/g,'').replace(/<\/?span[^>]*>/g,'');
test('card markup: purchase and sale; names, item ×quantity, total as the shop shows it, escaped, no ids',()=>{
 const buy=plain(tradeCardHTML({kind:'shop-purchase',shopId:'SHOP-X',shopName:'[TEST] Kettle',itemName:'Rope <50 ft>',quantity:2,totalText:'1 gp 5 sp',payFrom:'actor',payerName:'[TEST] Kestrel',actorName:'[TEST] Kestrel',userName:'Alice'}));
 assert.match(buy,/<h3>Bought at \[TEST\] Kettle<\/h3>/);
 for(const s of ['<strong>Buyer:</strong> Alice','<strong>Character:</strong> [TEST] Kestrel','<strong>Bought:</strong> Rope &lt;50 ft&gt; ×2','<strong>Total:</strong> 1 gp 5 sp','<strong>Paid from:</strong> [TEST] Kestrel&#39;s coins'])assert.ok(buy.includes(s),s);
 assert.equal(buy.includes('SHOP-X'),false,'no ids');
 const sale=plain(tradeCardHTML({kind:'shop-sale',shopName:'[TEST] Kettle',itemName:'Dagger',quantity:1,totalText:'1 gp',payTo:'purse',actorName:'[TEST] Kestrel',userName:'Alice'}));
 assert.match(sale,/Sold to \[TEST\] Kettle[\s\S]*Seller:<\/strong> Alice[\s\S]*Sold:<\/strong> Dagger ×1[\s\S]*Total:<\/strong> 1 gp[\s\S]*Paid into:<\/strong> the party purse/);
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
let chatDown=false;const chat=[];globalThis.ChatMessage={create:async d=>{if(chatDown)throw Error('chat is down');chat.push(d);return d;},getSpeaker:()=>({})};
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
const buy=(user,req)=>viaGM(user,()=>api.buy(req),'shop-buy',trade.executeBuy);
const sale=(user,req)=>viaGM(user,()=>api.sell(req),'shop-sell',sellMod.executeSell);
const cards=()=>chat.filter(m=>String(m.content).includes('ag-merchants-trade'));
const settle=()=>new Promise(r=>setTimeout(r,0));

let KETTLE;
test('setup: a shop that buys from players, shown to Alice only',async()=>{
 KETTLE=(await api.create({name:'[TEST] Kettle',buys:{enabled:true},lines:[{lineId:'ln_rope',priceCp:150,priceCoin:'sp',item:{name:'Rope',type:'loot',system:{quantity:1}}}]})).id;
 await set('playerAccessEnabled',true);await set('shopsEnabled',true);pf.enabled=true;
 await api.present(KETTLE,{mode:'users',userIds:['alice']});
 kestrel.system.currency={cp:1000,sp:0,ep:0,gp:20,pp:0};
});
test('a player purchase posts one card, whispered to the buyer and the GM only (no public card)',async()=>{
 chat.length=0;
 const msg=await buy(alice,{shopId:KETTLE,lineId:'ln_rope',quantity:2,actorId:'kestrel',payFrom:'actor',payerId:'kestrel',rev:api.get(KETTLE).rev});
 assert.match(msg,/2 Rope added to \[TEST\] Kestrel/);await settle();
 const c=cards();assert.equal(c.length,1);assert.deepEqual(c[0].whisper,['alice','gm']);
 assert.match(plain(c[0].content),/Bought at \[TEST\] Kettle[\s\S]*Buyer:<\/strong> Alice[\s\S]*Character:<\/strong> \[TEST\] Kestrel[\s\S]*Bought:<\/strong> Rope ×2[\s\S]*Total:<\/strong> 30 sp/);
 assert.ok(chat.every(m=>Array.isArray(m.whisper)&&m.whisper.length),'nothing public');
});
test('a player sale posts a card to the seller and the GM',async()=>{
 chat.length=0;
 const msg=await sale(alice,{shopId:KETTLE,itemId:'dag',actorId:'kestrel',quantity:1,payTo:'actor',rev:api.get(KETTLE).rev});
 assert.match(msg,/Dagger/);await settle();
 const c=cards();assert.equal(c.length,1);assert.deepEqual(c[0].whisper,['alice','gm']);
 assert.match(plain(c[0].content),/Sold to \[TEST\] Kettle[\s\S]*Sold:<\/strong> \[TEST\] Dagger ×1[\s\S]*Total:<\/strong> 1 gp[\s\S]*Paid into:<\/strong> \[TEST\] Kestrel&#39;s coins/);
});
test('chat down: purchase and sale still go through, nothing is rolled back, only a console warning',async()=>{
 const warns=[],was=console.warn;console.warn=(...a)=>warns.push(a.join(' '));chatDown=true;
 try{
  const before=structuredClone(kestrel.system.currency),n=kestrel.items.length;
  await buy(alice,{shopId:KETTLE,lineId:'ln_rope',quantity:1,actorId:'kestrel',payFrom:'actor',payerId:'kestrel',rev:api.get(KETTLE).rev});
  await settle();
  assert.equal(kestrel.items.length,n+1,'the rope stayed');
  assert.notDeepEqual(kestrel.system.currency,before,'the coins moved');
  assert.ok(warns.some(w=>/Could not post the chat card: chat is down/.test(w)));
 }finally{chatDown=false;console.warn=was;}
});
test('the Bank is retired: no services API, no entry in the GM list or editor, a stored service page is left alone and never reaches players',async()=>{
 assert.equal(api.services,undefined);
 const j=gmJ();
 await j.createEmbeddedDocuments('JournalEntryPage',[{name:'[TEST] Counting House',type:'text',flags:{[ID]:{service:{schema:'ag-utilities-service/1',id:'SVC-TEST-COUNTING-HOUSE',kind:'service',name:'[TEST] Counting House',merchant:{name:'[TEST] Clerk'},service:{type:'bank',settings:{feePercent:10}},presented:{mode:'all',userIds:[]},rev:1},log:[{id:'x1',kind:'bank-exchange'}]}}}]);
 const stored=()=>gmJ().pages.find(p=>p.flags?.[ID]?.service?.id==='SVC-TEST-COUNTING-HOUSE');
 const before=JSON.stringify(stored().flags);
 assert.deepEqual(api.list().map(s=>s.id),[KETTLE],'the old record is not a shop');
 await trade.syncPlayerView();
 assert.equal(viewJ().pages.some(p=>p.flags?.[ID]?.shopId==='SVC-TEST-COUNTING-HOUSE'),false,'players get no page for it');
 assert.equal(await as(alice,()=>trade.forMe().some(v=>v.id==='SVC-TEST-COUNTING-HOUSE')),false);
 const html=gmView.shopsView({tab:'shops',shopSub:'list',shopSearch:'',shopSort:'location'});
 assert.doesNotMatch(html,/Bank|Counting House|shop-new-service/);
 assert.equal(JSON.stringify(stored().flags),before,'the stored page is untouched, never deleted');
 await assert.rejects(()=>api.present('SVC-TEST-COUNTING-HOUSE',{mode:'all'}),/no longer exists/,'the GM cannot present it either');
});
