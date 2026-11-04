// 0.47.0: merchant tokens. The link (one Actor, one shop; kept by import update; out of Export), token to shop resolution, a player's
// double-click (shown / not shown / deleted / shops off), the GM not hijacked, the throttled notice, the Token HUD button, the
// Token#_onClickLeft2 wrapper (fallthrough, errors, uninstall) and the player open check in the API.
// Mocked Foundry globals: proves the logic, not the live canvas or double-click.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,normalizeShop,normalizeService,duplicateShop,merchantActorUuidOf,assertMerchantLinkFree,baseActorUuid,planShopImport,exportShopsPackage,projectShop} from '../scripts/core.mjs';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';

// ---- Pure rules ----
test('the link: a world Actor uuid or nothing; a missing field is no link; a bad one is refused plainly',()=>{
 assert.equal(merchantActorUuidOf(undefined),null);assert.equal(merchantActorUuidOf(''),null);assert.equal(merchantActorUuidOf(' Actor.abc123 '),'Actor.abc123');
 for(const bad of ['Compendium.x.y.Actor.abc','Scene.s.Token.t.Actor.a','Item.abc','abc',5,{}])assert.throws(()=>merchantActorUuidOf(bad),/must be an Actor from the Actors sidebar/);
 assert.equal('merchantActorUuid' in normalizeShop({id:'SHOP-A',name:'A'}),false,'no field, nothing stored');
 assert.deepEqual(normalizeShop({id:'SHOP-A',name:'A',merchantActorUuid:'Actor.abc'}).merchantActorUuids,['Actor.abc'],'0.48.0: the old single field is read as a one-item list and the save stores the list');
 assert.equal('merchantActorUuid' in normalizeShop({id:'SHOP-A',name:'A',merchantActorUuid:'Actor.abc'}),false,'the single field is dropped in the same save');
 assert.equal(normalizeService({id:'SVC-A',name:'A',service:{type:'bank',settings:{}},merchantActorUuid:'Actor.abc'}).merchantActorUuids[0],'Actor.abc','services use the same field');
});
test('one Actor, one shop: a second link is refused naming the first; the same record may keep its own',()=>{
 const a=normalizeShop({id:'SHOP-A',name:'[TEST] Anvil',merchantActorUuid:'Actor.abc'});
 assert.throws(()=>assertMerchantLinkFree([a],{id:'SHOP-B',merchantActorUuid:'Actor.abc'}),/^Error: That Actor already runs \[TEST\] Anvil\. One Actor can be linked to one shop\./);
 assert.doesNotThrow(()=>assertMerchantLinkFree([a],{id:'SHOP-A',merchantActorUuid:'Actor.abc'}));
 assert.doesNotThrow(()=>assertMerchantLinkFree([a],{id:'SHOP-B',merchantActorUuid:'Actor.other'}));
 assert.doesNotThrow(()=>assertMerchantLinkFree([a],{id:'SHOP-B'}));
 assert.equal('merchantActorUuid' in duplicateShop(a,{taken:['SHOP-A']}),false,'a copy starts unlinked');
});
test('token to Actor: a linked token uses its Actor, an unlinked token its base Actor; nothing usable gives null',()=>{
 assert.equal(baseActorUuid({uuid:'Actor.abc',isToken:false}),'Actor.abc');
 assert.equal(baseActorUuid({uuid:'Scene.s.Token.t.Actor.t',isToken:true,baseActor:{uuid:'Actor.abc'}}),'Actor.abc');
 assert.equal(baseActorUuid({uuid:'Scene.s.Token.t.Actor.t',isToken:true,baseActor:null,token:{actorId:'abc'}}),'Actor.abc');
 assert.equal(baseActorUuid({uuid:'Scene.s.Token.t.Actor.t',isToken:true,baseActor:null,token:{}}),null);
 assert.equal(baseActorUuid(null),null);assert.equal(baseActorUuid({get uuid(){throw Error('x');}}),null);
});
test('import update keeps the link; export and the import schema leave it out',()=>{
 const old=normalizeShop({id:'SHOP-TEST-TANNER',name:'Old',merchant:{name:'Hollis'},merchantActorUuid:'Actor.abc',rev:3,lines:[]});
 const rec={id:'SHOP-TEST-TANNER',entity_type:'Shop',status:'draft',version:'1.0.0',name:'[TEST] New',visibility:'gm',refs:[],provenance:{sources:['synthetic']},shop:{merchant_name:'[TEST] Hollis',lines:[]}};
 let n=0;const {writes,results}=planShopImport([rec],{mode:'update',shops:[old],randomId:()=>`r${++n}`});
 assert.equal(results[0].result,'updated');assert.deepEqual(writes.shops[0].merchantActorUuids,['Actor.abc']);assert.equal(writes.shops[0].name,'[TEST] New');
 const exp=exportShopsPackage({shops:[old],services:[normalizeService({id:'SVC-A',name:'A',service:{type:'bank',settings:{}},merchantActorUuid:'Actor.zzz'})]});
 assert.equal(JSON.stringify(exp).includes('Actor.'),false);assert.equal(/merchant_?actor/i.test(JSON.stringify(exp)),false);
 assert.deepEqual(projectShop(old).merchantActorUuids,['Actor.abc'],'the player view carries it, so a shown shop can be found from its token');
 assert.equal('merchantActorUuids' in projectShop(normalizeShop({id:'SHOP-B',name:'B'})),false);
});

// ---- Integration through main.mjs ----
const handlers={once:new Map()};const settings=new Map();const hooks=new Map();
globalThis.HTMLElement=class {};
let idn=0;const windows=[];
globalThis.foundry={utils:{randomID:()=>`id${++idn}`},applications:{api:{ApplicationV2:class{constructor(o){this.options=o;this.rendered=false;windows.push(this);}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},alice={id:'alice',name:'Alice',isGM:false,active:true},bob={id:'bob',name:'Bob',isGM:false,active:true};
const users=[gm,alice,bob];users.get=id=>users.find(u=>u.id===id);
const level=(doc,user)=>user.isGM?3:(doc.ownership?.[user.id]??doc.ownership?.default??0);
const LV={NONE:0,LIMITED:1,OBSERVER:2,OWNER:3};
const journals=[];
function mkPage(data,j){const page={...structuredClone(data),id:`pg${++idn}`,parent:j,testUserPermission:(u,l)=>level(page,u)>=LV[l],
 update:async d=>{Object.assign(page,structuredClone(d));},delete:async()=>{j.pages.splice(j.pages.indexOf(page),1);}};return page;}
globalThis.JournalEntry={create:async d=>{const j={...structuredClone(d),id:`j${++idn}`,pages:[],
 createEmbeddedDocuments:async(type,list)=>{for(const p of list)j.pages.push(mkPage(p,j));},
 updateEmbeddedDocuments:async(type,list)=>{for(const u of list){const p=j.pages.find(x=>x.id===u._id);for(const [k,v] of Object.entries(u)){if(k==='_id')continue;if(k.startsWith('flags.')){const path=k.split('.');let o=p;for(const s of path.slice(0,-1))o=o[s]??={};o[path.at(-1)]=v;}else p[k]=structuredClone(v);}}},
 deleteEmbeddedDocuments:async(type,ids)=>{j.pages=j.pages.filter(p=>!ids.includes(p.id));}};journals.push(j);return j;}};
const actors=[];actors.get=id=>actors.find(a=>a.id===id);
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0,OBSERVER:2}};
globalThis.fromUuid=async uuid=>actors.find(a=>a.uuid===uuid)??null;
const modules=new Map([[ID,{id:ID,active:true,version:'0.47.0'}]]);
globalThis.game={user:gm,users,actors,journal:journals,items:[],time:{worldTime:0},modules,tables:[],messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,o)=>settings.set(`${ns}.${key}`,{value:o.default,onChange:o.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}},
 socket:{emit(){},on(){}}};
// A stand-in Token class: Foundry's own double-click is _onClickLeft2.
const original=[];
class FakeToken{_onClickLeft2(event){original.push([this,event]);return 'foundry';}}
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[],Item:{typeLabels:{loot:'Loot'}},Token:{objectClass:FakeToken}};
const notes=[];globalThis.ui={notifications:{info:m=>notes.push(['info',m]),warn:m=>notes.push(['warn',m]),error:m=>notes.push(['error',m])}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>{if(!hooks.has(k))hooks.set(k,[]);hooks.get(k).push(fn);},off:()=>{},callAll:(k,...a)=>(hooks.get(k)??[]).forEach(f=>f(...a))};
await import('../scripts/main.mjs');
const trade=await import('../scripts/shop-buy.mjs');
const mt=await import('../scripts/merchant-tokens.mjs');
const shopsMod=await import('../scripts/shops.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=game.modules.get(ID).api.shops;
const as=async(user,fn)=>{const was=game.user;game.user=user;try{return await fn();}finally{game.user=was;}};
const set=(k,v)=>game.settings.set(ID,k,v);
const mkActor=(id,name)=>{const a={id,name,type:'npc',flags:{},getFlag:()=>undefined,uuid:`Actor.${id}`,documentName:'Actor',isToken:false,img:`icons/${id}.webp`};actors.push(a);return a;};
const merchant=mkActor('mer1','[TEST] Hollis'),other=mkActor('mer2','[TEST] Brin'),plain=mkActor('npc9','[TEST] Guard');
const tokenOf=a=>({actor:a});
const unlinkedTokenOf=a=>({actor:{uuid:`Scene.s1.Token.t1.Actor.${a.id}`,isToken:true,baseActor:a}});
const viewPage=()=>journals.find(j=>j.flags?.[ID]?.store==='shops-player')?.pages??[];
let SHOP,OTHER;
const shown=()=>windows.filter(w=>w.rendered).length;

test('setup: shops, links, and the one-Actor rule through the API (shops and services)',async()=>{
 await set('playerAccessEnabled',true);await set('shopsEnabled',true);
 const a=await api.create({name:'[TEST] Hollis Wares',merchant:{name:'[TEST] Hollis'},merchantActorUuid:'Actor.mer1',gmNotes:'GM only text.',lines:[{lineId:'l1',priceCp:100,priceCoin:'gp',item:{name:'Rope',type:'loot',system:{}}},{lineId:'lh',priceCp:5,hidden:true,item:{name:'Hidden Thing',type:'loot',system:{}}}]});
 SHOP=a.id;assert.deepEqual(a.merchantActorUuids,['Actor.mer1']);
 const b=await api.create({name:'[TEST] Brin Wares',merchant:{name:'[TEST] Brin'}});OTHER=b.id;
 await assert.rejects(()=>api.save({...b,merchantActorUuid:'Actor.mer1'}),/That Actor already runs \[TEST\] Hollis Wares\. One Actor can be linked to one shop/);
 await assert.rejects(()=>api.create({name:'[TEST] Third',merchantActorUuid:'Actor.mer1'}),/already runs/);
 await assert.rejects(()=>api.services.create({name:'[TEST] Bank',service:{type:'bank'},merchantActorUuid:'Actor.mer1'}),/already runs/);
 await assert.rejects(()=>api.save({...b,merchantActorUuid:'Compendium.x.Actor.q'}),/must be an Actor from the Actors sidebar/);
 assert.equal(api.get(OTHER).merchantActorUuids,undefined,'a refused save changes nothing');
 const svc=await api.services.create({name:'[TEST] Counting House',service:{type:'bank'},merchantActorUuid:'Actor.mer2'});
 assert.deepEqual(svc.merchantActorUuids,['Actor.mer2']);
 await assert.rejects(()=>api.save({...b,merchantActorUuid:'Actor.mer2'}),/already runs \[TEST\] Counting House/);
 const kept=await api.save({...api.get(SHOP),name:'[TEST] Hollis Wares'});assert.deepEqual(kept.merchantActorUuids,['Actor.mer1'],'saving a shop keeps its own link');
 assert.equal('merchantActorUuid' in await api.duplicate(SHOP),false);
 assert.equal(JSON.stringify(api.exportShops()).includes('Actor.'),false);
});
test('the editor link: a non-world or already used Actor is refused with a message, a free one sets the draft',async()=>{
 const app={shopDraft:{id:OTHER,merchant:{}}};
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.mer1'}),null);
 assert.match(notes.at(-1)[1],/\[TEST\] Hollis already runs \[TEST\] Hollis Wares/);assert.equal(app.shopDraft.merchantActorUuids,undefined);
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Item',uuid:'Item.x'}),null);
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.npc9'}),'Actor.npc9');assert.deepEqual(app.shopDraft.merchantActorUuids,['Actor.npc9']);assert.equal(app.shopDirty,true);
 const own={shopDraft:{id:SHOP,merchant:{}}};assert.equal(await shopsMod.linkMerchantActor(own,{type:'Actor',uuid:'Actor.mer1'}),'Actor.mer1','a shop may re-pick its own Actor');
 await as(alice,()=>assert.rejects(()=>shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.npc9'}),/GM only/));
});
test('players know which Actors have a merchant token (uuids only), never a shop name or state',async()=>{
 await trade.syncPlayerView();
 const idx=viewPage().find(p=>p.flags[ID].merchantIndex);
 assert.deepEqual(JSON.parse(idx.flags[ID].merchantIndex),['Actor.mer1','Actor.mer2']);
 for(const leak of ['Hollis Wares','GM only','Hidden Thing',SHOP,'SVC-'])assert.equal(JSON.stringify(idx.flags[ID]).includes(leak),false,leak);
 assert.deepEqual(idx.ownership,{default:2,alice:2,bob:2});
 await as(alice,()=>assert.deepEqual([...trade.merchantIndex()],['Actor.mer1','Actor.mer2']));
 await as(alice,()=>assert.deepEqual(api.forMe(),[],'the index page is not a shop'));
});
test('player double-click: not shown gives one throttled notice and no window; shown opens the player view only',async()=>{
 mt.resetNoticeThrottle();notes.length=0;
 await as(alice,async()=>{
  assert.equal(mt.handleTokenDoubleClick(tokenOf(merchant)),true,'handled: no Actor sheet either');
  assert.deepEqual(notes,[['info','The shop is closed.']]);
  mt.handleTokenDoubleClick(tokenOf(merchant));mt.handleTokenDoubleClick(unlinkedTokenOf(merchant));
  assert.equal(notes.length,1,'not repeated within 3 seconds');
  assert.equal(mt.noticeClosed(Date.now()+3001),true);assert.equal(notes.length,2,'again after 3 seconds');
 });
 assert.equal(shown(),0);
 await api.present(SHOP,{mode:'users',userIds:['bob']});await trade.syncPlayerView();
 notes.length=0;mt.resetNoticeThrottle();
 await as(alice,()=>{assert.equal(mt.handleTokenDoubleClick(tokenOf(merchant)),true);});
 assert.deepEqual(notes,[['info','The shop is closed.']],'shown to Bob only: closed for Alice');assert.equal(shown(),0);
 await as(bob,async()=>{assert.equal(mt.handleTokenDoubleClick(tokenOf(merchant)),true);await new Promise(r=>setTimeout(r,0));});
 assert.equal(shown(),1,'Bob gets the shop window');
 const w=windows.find(x=>x.rendered);assert.equal(w.shopId,SHOP);
 const view=await as(bob,()=>trade.viewOf(SHOP));
 for(const leak of ['GM only','Hidden Thing','costCp','gmNotes'])assert.equal(JSON.stringify(view).includes(leak),false,leak);
 await w.close();
});
test('an unlinked token of a linked Actor works; other Actors and tokens without an Actor are left to Foundry',async()=>{
 await api.present(SHOP,{mode:'all'});await trade.syncPlayerView();notes.length=0;
 await as(alice,async()=>{
  assert.equal(mt.handleTokenDoubleClick(unlinkedTokenOf(merchant)),true);await new Promise(r=>setTimeout(r,0));
  assert.equal(shown(),1);
  assert.equal(mt.handleTokenDoubleClick(tokenOf(plain)),false);assert.equal(mt.handleTokenDoubleClick(unlinkedTokenOf(plain)),false);
  assert.equal(mt.handleTokenDoubleClick({actor:null}),false);assert.equal(mt.handleTokenDoubleClick(null),false);assert.equal(mt.handleTokenDoubleClick({get actor(){throw Error('x');}}),false);
 });
 assert.deepEqual(notes,[]);windows.find(x=>x.rendered)?.close();
});
test('the GM is not hijacked: double-click falls through; the GM link lookup works for the HUD',async()=>{
 await as(gm,()=>{assert.equal(mt.handleTokenDoubleClick(tokenOf(merchant)),false);assert.equal(mt.linkedRecord(tokenOf(merchant).actor).id,SHOP);assert.equal(mt.linkedRecord(unlinkedTokenOf(merchant).actor).id,SHOP);assert.equal(mt.linkedRecord(plain),null);});
});
test('unshown while it is open: the window stays and shows the closed state; the next double-click says closed',async()=>{
 await as(bob,async()=>{mt.handleTokenDoubleClick(tokenOf(merchant));await new Promise(r=>setTimeout(r,0));});
 const w=windows.find(x=>x.rendered);assert.ok(w);
 await api.stopShowing(SHOP);await trade.syncPlayerView();
 await as(bob,async()=>{assert.match(await w._renderHTML(),/This shop is closed now/);});
 notes.length=0;mt.resetNoticeThrottle();await as(bob,()=>mt.handleTokenDoubleClick(tokenOf(merchant)));assert.deepEqual(notes,[['info','The shop is closed.']]);
 await w.close();
});
test('the API itself refuses a shop that is not shown to a player (and the token path never uses a list look)',async()=>{
 await as(alice,async()=>{
  await assert.rejects(()=>api.open(SHOP),/^Error: This shop is not open for you\.$/);
  await assert.rejects(()=>trade.openShop(SHOP,{presentedOnly:true}),/This shop is not open for you/);
 });
 await api.present(SHOP,{mode:'users',userIds:['bob']});await trade.syncPlayerView();
 await as(alice,()=>assert.rejects(()=>api.open(SHOP),/not open for you/));
 const w=await as(bob,()=>api.open(SHOP));assert.equal(w.rendered,true);await w.close();
});
test('shop deleted: the index drops the Actor and the token goes back to Foundry; shops or Player Access off does the same',async()=>{
 await api.stopShowing(SHOP);await api.delete(SHOP,{confirm:true});await trade.syncPlayerView();
 await as(alice,()=>{assert.equal(mt.handleTokenDoubleClick(tokenOf(merchant)),false);assert.equal(mt.handleTokenDoubleClick(tokenOf(other)),true,'the Bank still has its token (closed)');});
 await set('shopsEnabled',false);notes.length=0;
 await as(alice,()=>assert.equal(mt.handleTokenDoubleClick(tokenOf(other)),false,'shops off for players: nothing special'));
 await set('shopsEnabled',true);await set('playerAccessEnabled',false);
 await as(alice,()=>assert.equal(mt.handleTokenDoubleClick(tokenOf(other)),false,'Player Access off: nothing special'));
 await set('playerAccessEnabled',true);assert.deepEqual(notes,[]);
});

// ---- The Token wrapper ----
test('Shops on: the wrapper is installed at ready, the HUD hook is registered, status says so',()=>{
 assert.equal(FakeToken.prototype._onClickLeft2.__agMerchantWrapper,true);
 assert.ok((hooks.get('renderTokenHUD')??[]).length>=1);
 assert.deepEqual(api.merchantTokens.status(),{installed:true,reason:null});
 assert.equal(api.merchantTokens.contract,'ag-merchants-merchant-tokens/1');
});
test('wrapper: a handled click skips Foundry; anything else, and any error, runs Foundry\'s own handler with its arguments',async()=>{
 original.length=0;const t=new FakeToken();t.actor=other;
 await as(alice,()=>{assert.equal(t._onClickLeft2({e:1}),undefined,'handled: the closed notice or the shop, no Actor sheet');});assert.equal(original.length,0);
 const free=new FakeToken();free.actor=plain;
 await as(alice,()=>{assert.equal(free._onClickLeft2({e:2}),'foundry');});assert.deepEqual(original.at(-1)[1],{e:2});
 await as(gm,()=>{assert.equal(t._onClickLeft2({e:3}),'foundry','the GM keeps the sheet');});
 const boom=new FakeToken();Object.defineProperty(boom,'actor',{get(){throw Error('boom');}});
 await as(alice,()=>{assert.equal(boom._onClickLeft2({e:4}),'foundry');});
});
test('wrapper on its own fake: installs once, falls through on a throwing handler, uninstalls cleanly, missing method is a quiet no',()=>{
 class T{_onClickLeft2(){return 'orig';}}class Sub extends T{}
 assert.equal(mt.installTokenWrapper({tokenClass:undefined}).installed,false);
 assert.match(mt.installTokenWrapper({tokenClass:class{}}).reason,/no Token double-click/);
 const w=mt.installTokenWrapper({tokenClass:T,handle:()=>{throw Error('x');}});
 assert.equal(w.installed,true);assert.equal(mt.installTokenWrapper({tokenClass:T}).installed,false,'never wrapped twice');
 assert.equal(new T()._onClickLeft2(),'orig','a throwing handler falls through');
 w.uninstall();assert.equal(Object.getOwnPropertyDescriptor(T.prototype,'_onClickLeft2').value.__agMerchantWrapper,undefined,'original restored');
 // inherited method: installing adds an own property on the subclass prototype and uninstall removes it again
 const s=mt.installTokenWrapper({tokenClass:Sub,handle:()=>true});assert.equal(new Sub()._onClickLeft2(),undefined);s.uninstall();
 assert.equal(Object.prototype.hasOwnProperty.call(Sub.prototype,'_onClickLeft2'),false);assert.equal(new Sub()._onClickLeft2(),'orig');
 // another module wrapped after us: we stay in the chain but stop acting
 const w3=mt.installTokenWrapper({tokenClass:T,handle:()=>true});const ours=T.prototype._onClickLeft2;const theirs=function(...a){return ours.apply(this,a);};T.prototype._onClickLeft2=theirs;
 w3.uninstall();assert.equal(T.prototype._onClickLeft2,theirs);assert.equal(new T()._onClickLeft2(),'orig','inactive wrapper passes through');
});

// ---- The Token HUD ----
test('Token HUD: an Open shop button only for the GM and only for a linked token; real button with aria-label and tooltip',async()=>{
 await set('shopsEnabled',true);
 const svc=api.services.list().find(s=>s.merchantActorUuids?.includes('Actor.mer2'));assert.ok(svc);
 const doc=new FakeDocument(),html=doc.createElement('div'),col=doc.createElement('div',{class:'col right'});html.append(col);
 const hud=a=>({object:{actor:a},element:html});
 await as(alice,()=>assert.equal(mt.addHudButton(hud(other),html,{doc}),null));assert.equal(col.children.length,0,'players get no button');
 await as(gm,()=>{
  assert.equal(mt.addHudButton(hud(plain),html,{doc}),null);assert.equal(col.children.length,0,'unlinked token: none');
  const b=mt.addHudButton(hud(other),html,{doc});
  assert.equal(b.tagName,'BUTTON');assert.equal(b.getAttribute('type'),'button');assert.equal(b.getAttribute('aria-label'),'Open shop');assert.equal(b.getAttribute('data-tooltip'),'Open shop');
  assert.equal(col.children.length,1);assert.equal(mt.addHudButton(hud(other),html,{doc}),null,'not added twice');
  assert.equal(mt.addHudButton(hud(unlinkedTokenOf(plain).actor),html,{doc}),null);
 });
 assert.equal(mt.addHudButton(null,null,{doc}),null,'bad input never throws');
});
test('GM Open shop: a shown shop opens its window; a hidden one says so and opens the Shops tab',async()=>{
 const rec=api.services.list().find(s=>s.merchantActorUuids?.includes('Actor.mer2'));
 notes.length=0;
 await as(gm,async()=>{await mt.openLinkedShopAsGM({...rec,presented:null});});
 assert.match(notes.at(-1)[1],/is not shown to players\. Present it in the Shops tab to open it\./);
 await as(alice,()=>assert.rejects(()=>mt.openLinkedShopAsGM(rec),/GM only/));
});

// ---- 0.48.1: Foundry 14 routes a double-click through Token#_canView (needs LIMITED on the Actor) and each token binds its callbacks when it is drawn ----
test('0.48.1 _canView: a player may double-click a merchant token without permission on the Actor; never less than Foundry allows; removed on uninstall',()=>{
 class P{_canView(){return this.limited===true;}_onClickLeft2(){return 'orig';}}
 const merchantTok=Object.assign(new P(),{layer:{active:true},merchant:true}),plainTok=Object.assign(new P(),{layer:{active:true}}),ownTok=Object.assign(new P(),{layer:{active:true},limited:true});
 const w=mt.installTokenWrapper({tokenClass:P,handle:()=>false,mayView:t=>t.merchant===true,placeables:()=>[]});
 assert.equal(w.installed,true);
 assert.equal(merchantTok._canView(),true,'no permission on the Actor, but a merchant token');
 assert.equal(plainTok._canView(),false,'any other token keeps Foundry\'s answer');assert.equal(ownTok._canView(),true,'Foundry\'s yes stays yes');
 const inactiveLayer=Object.assign(new P(),{layer:{active:false},merchant:true});assert.equal(inactiveLayer._canView(),false,'only while the Tokens layer is active, like Foundry');
 class Q{_canView(){return false;}_onClickLeft2(){}}const thrower=mt.installTokenWrapper({tokenClass:Q,mayView:()=>{throw Error('x');},placeables:()=>[]});
 assert.equal(thrower.installed,true);assert.equal(Object.assign(new Q(),{layer:{active:true}})._canView(),false,'a throwing check keeps Foundry\'s answer');thrower.uninstall();
 w.uninstall();assert.equal(Object.prototype.hasOwnProperty.call(P.prototype,'_canView'),true);assert.equal(P.prototype._canView.__agMerchantWrapper,undefined,'the original _canView is back');
 assert.equal(merchantTok._canView(),false);
});
test('0.48.1 tokens already on the canvas are re-pointed at the wrapped functions, and back on uninstall',()=>{
 class P{_canView(){return false;}_onClickLeft2(){return 'orig';}}
 const origClick=P.prototype._onClickLeft2,origView=P.prototype._canView;
 const mk=()=>({mouseInteractionManager:{callbacks:{clickLeft2:origClick,hover:5},permissions:{clickLeft2:origView}}});
 const a=mk(),b=mk();b.mouseInteractionManager.callbacks.clickLeft2=function other(){};
 const w=mt.installTokenWrapper({tokenClass:P,handle:()=>true,mayView:()=>true,placeables:()=>[a,b,{}, {mouseInteractionManager:null}]});
 assert.equal(a.mouseInteractionManager.callbacks.clickLeft2.__agMerchantWrapper,true,'bound before the module was ready: now wrapped');
 assert.equal(a.mouseInteractionManager.permissions.clickLeft2.__agMerchantWrapper,true);
 assert.equal(a.mouseInteractionManager.callbacks.hover,5,'other callbacks untouched');
 assert.equal(b.mouseInteractionManager.callbacks.clickLeft2.name,'other','a callback another module replaced is left alone');
 w.uninstall();
 assert.equal(a.mouseInteractionManager.callbacks.clickLeft2,origClick);assert.equal(a.mouseInteractionManager.permissions.clickLeft2,origView);
 const none=mt.installTokenWrapper({tokenClass:class{_onClickLeft2(){}},placeables:()=>{throw Error('no canvas');}});assert.equal(none.installed,true,'no canvas yet is fine');none.uninstall();
});
