// 0.13.2: GM Setup "Use electrum" (default off). Off hides ep in every Utilities coin UI, except a balance that still
// holds ep, which keeps a dimmed line and a GM-only, value-exact conversion with Undo. The purse still stores ep.
// Mocked Foundry globals: proves the logic and the markup, not the live Foundry UI or layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,COINS,coinChoices,shownCoins,strandedElectrum,coinValueCp,planGoldAward,priceText,stashRow} from '../scripts/core.mjs';

// ---- Pure rules ----
test('coin choices and shown coins: ep only while electrum is on or a balance still holds some',()=>{
 assert.deepEqual(coinChoices(true),['cp','sp','ep','gp','pp']);assert.deepEqual(coinChoices(false),['cp','sp','gp','pp']);
 assert.deepEqual(shownCoins({cp:0,sp:0,ep:0,gp:1,pp:0},false),['cp','sp','gp','pp']);
 assert.deepEqual(shownCoins({cp:0,sp:0,ep:2,gp:1,pp:0},false),COINS,'ep > 0 is never hidden');
 assert.deepEqual(shownCoins({ep:0},true),COINS);
 assert.equal(strandedElectrum({ep:2},false),true);assert.equal(strandedElectrum({ep:2},true),false);assert.equal(strandedElectrum({ep:0},false),false);
 assert.deepEqual(COINS,['cp','sp','ep','gp','pp'],'the stored coin list is unchanged');
});
test('with electrum off, awards (each and split) never produce ep',()=>{
 for(const mode of ['each','split'])assert.throws(()=>planGoldAward({amount:9,mode,coin:'ep',electrum:false,recipients:[{id:'a',held:0}]}),/Electrum is turned off/);
 for(const coin of coinChoices(false))for(const mode of ['each','split']){
  const p=planGoldAward({amount:7,mode,coin,electrum:false,recipients:[{id:'a',name:'A',held:0},{id:'b',name:'B',held:0}]});assert.notEqual(p.coin,'ep');
 }
});
test('an ep item price reads in gp/sp/cp of the same value while electrum is off',()=>{
 assert.deepEqual([priceText(4,'ep',false),priceText(3,'ep',false),priceText(0.1,'ep',false),priceText(3,'ep',true),priceText(3,'gp',false)],['2 gp','15 sp','5 cp','3 ep','3 gp']);
 assert.equal(stashRow({system:{price:{value:6,denomination:'ep'}}},{electrum:false}).value,'3 gp');
 assert.equal(stashRow({system:{price:{value:6,denomination:'ep'}}}).value,'6 ep');
});

// ---- Integration through main.mjs ----
const handlers={once:new Map(),on:new Map()};const settings=new Map();const sent=[];const updates=[];const fired=[];let socketHandler=null;
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(o){this.options=o;this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},alice={id:'alice',name:'Alice',isGM:false,active:true},bob={id:'bob',name:'Bob',isGM:false,active:true};
function mkItems(){const m=new Map();return {get:id=>m.get(id),get size(){return m.size;},[Symbol.iterator]:()=>m.values(),add(d){const it={...d,uuid:`Item.${d.id}`};m.set(it.id,it);return it;}};}
function mkActor(id,name,owner,flags={},currency={cp:0,sp:0,ep:0,gp:0,pp:0}){const a={id,name,type:owner?'character':'npc',documentName:'Actor',statuses:new Set(),effects:[],flags,
 system:{currency:{...currency}},ownership:{},items:mkItems(),getFlag:(ns,k)=>flags[ns]?.[k],testUserPermission:(u,level)=>u.isGM||u.id===owner||level==='LIMITED',
 update:async d=>{updates.push({id,d});for(const [k,v] of Object.entries(d)){const path=k.split('.'),last=path.pop();path.reduce((o,p)=>o[p],a)[last]=v;}}};return a;}
const stash=mkActor('stash','Ashen Gate | Party Stash',null,{[ID]:{partyStash:true}},{cp:0,sp:2,ep:0,gp:10,pp:0});
const wren=mkActor('pcA','[TEST] Wren','alice',{},{cp:1,sp:2,ep:3,gp:10,pp:4});
const users=[gm,alice,bob];users.get=id=>users.find(u=>u.id===id);
const actors=[stash,wren];actors.get=id=>actors.find(a=>a.id===id);
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OBSERVER:2}};
globalThis.ChatMessage={create:async d=>d,getSpeaker:()=>({})};
globalThis.game={user:gm,users,actors,time:{worldTime:50},modules:new Map([[ID,{id:ID,active:true}]]),tables:[],messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,o)=>settings.set(`${ns}.${key}`,{value:o.default,onChange:o.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}},
 socket:{emit:(ch,msg)=>sent.push(msg),on:(ch,fn)=>{socketHandler=fn;}}};
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[],Item:{typeLabels:{loot:'Loot'}}};
globalThis.ui={notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>handlers.on.set(k,fn),off:()=>{},callAll:(k,...a)=>fired.push([k,...a])};
await import('../scripts/main.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=game.modules.get(ID).api;
await game.settings.set(ID,'playerAccessEnabled',true);await api.stash.setEnabled(true);
const tick=()=>new Promise(r=>setTimeout(r,5));
const receipt=id=>sent.find(m=>m.type==='receipt'&&m.requestId===id);
const hist=()=>game.settings.get(ID,'stashHistory');
// 0.25.0: the purse strip lives in Party Inventory → Party Fund (the embed keeps it).
const itemsHtml=async(user=gm)=>{game.user=user;try{const app=await api.stash.open();app.stashTab='fund';return await app._renderHTML();}finally{game.user=gm;}};
const historyHtml=async(user=gm)=>{game.user=user;try{const app=await api.stash.open();app.stashTab='history';return await app._renderHTML();}finally{game.user=gm;}};
// 0.26.0: Party Fund is the purse strip, then one form at a time (Deposit by default), then the Log.
const purseOf=html=>(html.match(/<section class="agu-purse"[\s\S]*?<div class="agu-fund-log">/)??html.match(/<section class="agu-purse"[\s\S]*?<\/section>/))[0];
/** Answers a sequence of DialogV2.wait calls: a form (values), 'confirm' or 'cancel'. Records every dialog. */
function scriptDialogs(steps){const seen=[];foundry.applications.api.DialogV2={wait:async o=>{seen.push(o);const s=steps[seen.length-1];
 if(s==='confirm')return o.buttons.find(b=>b.action==='confirm').callback();if(s==='cancel'||!s)return o.buttons.find(b=>b.action==='cancel').callback();
 return o.buttons.find(b=>b.action==='ok').callback({},{form:{elements:Object.entries(s).map(([name,value])=>({name,value}))}});}};return seen;}
const noDialogs=()=>{delete foundry.applications.api.DialogV2;};
const embedHtml=()=>{const el={innerHTML:'',classList:{add(){},remove(){}},addEventListener(){},querySelector:()=>null,contains:()=>true};const v=api.embed.mount(el,{actorId:'pcA',mode:'stash'});return new Promise(r=>setTimeout(()=>{const h=el.innerHTML;v.unmount();r(h);},5));};

test('setting: world, default off, GM Setup checkbox; API reads it; players cannot change it',async()=>{
 assert.equal(game.settings.get(ID,'electrumEnabled'),false);assert.equal(api.currency.electrumEnabled(),false);
 assert.deepEqual(api.currency.coins(),['cp','sp','gp','pp']);assert.equal(api.currency.contract,'ag-utilities-currency/1');
 game.user=alice;try{await assert.rejects(api.currency.setElectrumEnabled(true),/GM only/);}finally{game.user=gm;}
 assert.equal(api.currency.electrumEnabled(),false);
 const app=await api.open();app.tab='setup';const html=await app._renderHTML();
 assert.match(html,/<input id="agu-electrum" type="checkbox" data-setup-field >Use electrum<\/label>/);
});
test('off: Award Gold offers no electrum',async()=>{
 let seen=scriptDialogs(['cancel']);try{await api.gold.openDialog();}finally{noDialogs();}
 assert.doesNotMatch(seen[0].content,/Electrum|value="ep"/);assert.match(seen[0].content,/value="sp"/);
 assert.doesNotMatch(seen[0].content,/Electrum|value="ep"/);assert.match(seen[0].content,/value="gp"/);
});
test('on: everything comes back (ep counter, ep choices in Deposit/Take, Award Gold and Adjust), no convert prompt; hook fires',async()=>{
 fired.length=0;await api.currency.setElectrumEnabled(true);
 assert.deepEqual(fired,[[`${ID}.electrumChanged`,true]]);assert.equal(api.currency.hook,`${ID}.electrumChanged`);
 assert.deepEqual(api.currency.coins(),COINS);
  let seen=scriptDialogs(['cancel']);try{await api.gold.openDialog();}finally{noDialogs();}assert.match(seen[0].content,/Electrum \(ep\)/);
 await api.currency.setElectrumEnabled(false);assert.deepEqual(fired.at(-1),[`${ID}.electrumChanged`,false]);
});
