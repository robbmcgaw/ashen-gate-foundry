// 0.48.0: "Link merchant actors…" and several Actors per shop. The pure planner (both sources, many NPCs, conflicts, additive, reasons),
// the importer keeping the pack's merchant NPCs (create, update, never cleared, export round trip, Duplicate), the list link (0.47.0 single
// field read as a one-item list), the GM-only API (preview writes nothing, apply adds only the ticked rows, idempotent), the player index
// page, and the Maintenance view and its actions. Mocked Foundry globals: proves the logic, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,normalizeShop,duplicateShop,planShopImport,exportShopsPackage,planMerchantLinks,merchantNpcIdOf,npcIdsFromRefs,merchantActorUuidsOf,projectShop,assertMerchantLinkFree} from '../scripts/core.mjs';

// ---- Pure rules ----
const A1={uuid:'Actor.a1',name:'[TEST] Hollis'},A2={uuid:'Actor.a2',name:'[TEST] Brin'},A3={uuid:'Actor.a3',name:'[TEST] Marit'},A4={uuid:'Actor.a4',name:'[TEST] Ewan'};
const world=[A1,A2,A3,A4];
const lk={actorByUuid:u=>world.find(a=>a.uuid===u)??null,actorsByNpcId:id=>({'NPC-TEST-HOLLIS':[A1],'NPC-TEST-BRIN':[A2],'NPC-TEST-MARIT':[A3],'NPC-TEST-EWAN':[A4],'NPC-TEST-TWIN':[A3,A4]}[id]??[])};
const rec=(id,extra={})=>({id,name:`[TEST] ${id}`,merchant:{name:'[TEST] M'},...extra});
const byId=plan=>Object.fromEntries(plan.rows.map(r=>[r.id,r]));
const uuids=r=>r.actors.map(a=>a.uuid);

test('the list link: 0.47.0 single field reads as a one-item list; a save stores the list and drops the single field',()=>{
 assert.deepEqual(merchantActorUuidsOf({merchantActorUuid:'Actor.a'}),['Actor.a']);
 assert.deepEqual(merchantActorUuidsOf({merchantActorUuids:['Actor.a','Actor.b'],merchantActorUuid:'Actor.a'}),['Actor.a','Actor.b'],'no repeats');
 assert.deepEqual(merchantActorUuidsOf({merchantActorUuids:['Compendium.x.Actor.q',5,'Actor.c']}),['Actor.c']);assert.deepEqual(merchantActorUuidsOf(null),[]);
 const s=normalizeShop({id:'SHOP-A',name:'A',merchantActorUuids:['Actor.a','Actor.b'],merchantActorUuid:'Actor.c'});
 assert.deepEqual(s.merchantActorUuids,['Actor.a','Actor.b','Actor.c']);assert.equal('merchantActorUuid' in s,false);
 assert.equal('merchantActorUuids' in normalizeShop({id:'SHOP-A',name:'A'}),false);
 assert.throws(()=>normalizeShop({id:'SHOP-A',name:'A',merchantActorUuids:['Item.x']}),/must be an Actor from the Actors sidebar/);
 assert.throws(()=>normalizeShop({id:'SHOP-A',name:'A',merchantActorUuids:'Actor.a'}),/must be a list/);
 assert.deepEqual(projectShop(s).merchantActorUuids,['Actor.a','Actor.b','Actor.c'],'the player view carries the list');
 assert.deepEqual(projectShop({...s,merchantActorUuids:undefined,merchantActorUuid:'Actor.old'}).merchantActorUuids,['Actor.old']);
});
test('one Actor, one shop: any Actor of a shop may not belong to another; one shop may have many',()=>{
 const a=normalizeShop({id:'SHOP-A',name:'[TEST] Soft Goods',merchantActorUuids:['Actor.m','Actor.e']});
 assert.throws(()=>assertMerchantLinkFree([a],{id:'SHOP-B',merchantActorUuids:['Actor.x','Actor.e']}),/^Error: That Actor already runs \[TEST\] Soft Goods\./);
 assert.throws(()=>assertMerchantLinkFree([a],{id:'SHOP-B',merchantActorUuid:'Actor.m'}),/already runs/,'the old field is checked too');
 assert.doesNotThrow(()=>assertMerchantLinkFree([a],{id:'SHOP-A',merchantActorUuids:['Actor.m','Actor.e','Actor.new']}));
 assert.doesNotThrow(()=>assertMerchantLinkFree([a],{id:'SHOP-B',merchantActorUuids:['Actor.x']}));
});
test('NPC id rules: every related NPC- ref, in order; other refs ignored; a malformed one is refused',()=>{
 assert.equal(merchantNpcIdOf(undefined),null);assert.equal(merchantNpcIdOf(' NPC-TEST-A '),'NPC-TEST-A');
 for(const bad of ['npc-a','NPC-a','FAC-A',5,{}])assert.throws(()=>merchantNpcIdOf(bad),/must be an NPC-\* id/);
 assert.deepEqual(npcIdsFromRefs([{relation:'located_at',target_id:'LOC-X'},{relation:'related',target_id:'FAC-GUILD'},{relation:'related',target_id:'NPC-ONE'},{relation:'related',target_id:'NPC-TWO'},{relation:'related',target_id:'NPC-ONE'}]),['NPC-ONE','NPC-TWO']);
 assert.deepEqual(npcIdsFromRefs([{relation:'located_at',target_id:'NPC-NOT-RELATED'}]),[]);assert.deepEqual(npcIdsFromRefs(undefined),[]);assert.deepEqual(npcIdsFromRefs([{relation:'related'}]),[]);
 assert.throws(()=>npcIdsFromRefs([{relation:'related',target_id:'NPC-bad'}]),/must be an NPC-\* id/);
});
test('planner: the editor reference and every NPC id make the shop\'s Actors (a shop may have several)',()=>{
 const p=planMerchantLinks([
  rec('SHOP-A',{merchant:{name:'x',actor:{uuid:'Actor.a1',id:'a1',name:'Hollis'}}}),
  rec('SHOP-B',{merchantNpcIds:['NPC-TEST-BRIN']}),
  rec('SHOP-SOFT',{merchantNpcIds:['NPC-TEST-MARIT','NPC-TEST-EWAN']}),
  rec('SHOP-C',{merchant:{name:'x',actor:{uuid:'Actor.a1'}},merchantNpcIds:['NPC-TEST-HOLLIS']}),
 ],lk),r=byId(p);
 assert.deepEqual([r['SHOP-A'].status,r['SHOP-A'].actors],['skipped',r['SHOP-A'].actors],'A1 is also wanted by SHOP-C');
 assert.match(r['SHOP-A'].reason,/is also the match for \[TEST\] SHOP-C/);
 assert.deepEqual([r['SHOP-B'].status,r['SHOP-B'].actors[0].source,r['SHOP-B'].actors[0].name],['ready','npc-id','[TEST] Brin']);
 assert.deepEqual([r['SHOP-SOFT'].status,uuids(r['SHOP-SOFT'])],['ready',['Actor.a3','Actor.a4']],'both people become tokens of the one shop');
 assert.equal(r['SHOP-C'].status,'skipped');
 const solo=byId(planMerchantLinks([rec('SHOP-C',{merchant:{name:'x',actor:{uuid:'Actor.a1'}},merchantNpcIds:['NPC-TEST-HOLLIS']})],lk))['SHOP-C'];
 assert.deepEqual([solo.status,uuids(solo),solo.actors[0].source],['ready',['Actor.a1'],'editor'],'the same Actor from both sources is listed once');
});
test('planner: it only adds; a shop that has all its Actors is not a row, one with some gets the rest',()=>{
 const p=planMerchantLinks([
  rec('SHOP-FULL',{merchantActorUuids:['Actor.a2'],merchantNpcIds:['NPC-TEST-BRIN']}),
  rec('SHOP-HALF',{merchantActorUuids:['Actor.a3'],merchantNpcIds:['NPC-TEST-MARIT','NPC-TEST-EWAN']}),
  rec('SHOP-OLD',{merchantActorUuid:'Actor.a1',merchantNpcIds:['NPC-TEST-HOLLIS']}),
 ],lk),r=byId(p);
 assert.equal(r['SHOP-FULL'],undefined);assert.equal(r['SHOP-OLD'],undefined,'a 0.47.0 single link counts as linked');
 assert.deepEqual(uuids(r['SHOP-HALF']),['Actor.a4']);assert.equal(r['SHOP-HALF'].status,'ready');assert.equal(p.linked,2);
});
test('planner: a missing NPC among several is noted, the others are still linked',()=>{
 const r=byId(planMerchantLinks([rec('SHOP-S',{merchantNpcIds:['NPC-TEST-MARIT','NPC-TEST-GHOST']})],lk))['SHOP-S'];
 assert.equal(r.status,'ready');assert.deepEqual(uuids(r),['Actor.a3']);assert.deepEqual(r.notes,['NPC NPC-TEST-GHOST is not in this world.']);
});
test('planner: unmatched shops say why; names are never matched',()=>{
 const p=planMerchantLinks([
  rec('SHOP-NONE'),
  rec('SHOP-GONE',{merchantNpcIds:['NPC-TEST-GHOST']}),
  rec('SHOP-GONE2',{merchantNpcIds:['NPC-TEST-GHOST','NPC-TEST-GHOST2']}),
  rec('SHOP-STALE',{merchant:{name:'x',actor:{uuid:'Actor.deleted'}}}),
  rec('SHOP-COMPENDIUM',{merchant:{name:'x',actor:{uuid:'Compendium.pack.Actor.a1'}}}),
  rec('SHOP-NAME',{name:'[TEST] Hollis',merchant:{name:'[TEST] Hollis'}}),
  rec('SHOP-GROUP',{merchant:{name:'[TEST] Marit Oakes and Ewan Teal'}}),
 ],lk),r=byId(p);
 assert.equal(r['SHOP-NONE'].reason,'No NPC id on this shop.');assert.equal(r['SHOP-GONE'].reason,'NPC not in this world.');assert.equal(r['SHOP-GONE2'].reason,'None of its NPCs are in this world.');
 assert.equal(r['SHOP-STALE'].reason,'The Actor saved in the shop editor is not in this world.');
 assert.equal(r['SHOP-COMPENDIUM'].reason,'The Actor saved in the shop editor is not a world Actor.','a compendium uuid is not a world Actor');
 for(const id of ['SHOP-NAME','SHOP-GROUP'])assert.equal(r[id].status,'unmatched',`${id}: a matching name is not a mapping`);
 assert.ok(p.rows.every(x=>x.status==='unmatched'&&!x.actors.length));
});
test('planner: conflicts leave the contested Actor out of every shop involved',()=>{
 const p=planMerchantLinks([
  rec('SHOP-1',{merchantNpcIds:['NPC-TEST-HOLLIS']}),rec('SHOP-2',{merchant:{name:'x',actor:{uuid:'Actor.a1'}}}),// both resolve to A1
  rec('SHOP-TWIN',{merchantNpcIds:['NPC-TEST-TWIN']}),// two Actors share the id
  rec('SHOP-TAKEN',{merchantNpcIds:['NPC-TEST-BRIN','NPC-TEST-MARIT']}),rec('SHOP-OWNER',{merchantActorUuids:['Actor.a2']}),// A2 already runs a shop
 ],lk),r=byId(p);
 assert.equal(r['SHOP-1'].status,'skipped');assert.match(r['SHOP-1'].reason,/is also the match for \[TEST\] SHOP-2\. One Actor can run one shop/);
 assert.equal(r['SHOP-2'].status,'skipped');assert.match(r['SHOP-2'].reason,/\[TEST\] SHOP-1/);
 assert.equal(r['SHOP-TWIN'].status,'skipped');assert.match(r['SHOP-TWIN'].reason,/More than one Actor in this world has the NPC id NPC-TEST-TWIN/);
 assert.equal(r['SHOP-TAKEN'].status,'ready','Marit is still free');assert.deepEqual(uuids(r['SHOP-TAKEN']),['Actor.a3']);
 assert.deepEqual(r['SHOP-TAKEN'].notes,['[TEST] Brin already runs [TEST] SHOP-OWNER.']);
 assert.equal(r['SHOP-OWNER'],undefined);
});
// ---- Importer and export ----
const shopRec=(id,refs,extra={})=>({id,entity_type:'Shop',status:'draft',version:'1.0.0',name:`[TEST] ${id}`,visibility:'gm',refs,provenance:{sources:['synthetic']},shop:{merchant_name:'[TEST] Hollis',lines:[]},...extra});
const plan=(records,o={})=>{let n=0;return planShopImport(records,{randomId:()=>`r${++n}`,...o});};
const rel=id=>({relation:'related',target_id:id,mode:'optional'});
test('import create stores every related NPC ref; update refreshes them; a file that omits them never clears them',()=>{
 const refs=[{relation:'located_at',target_id:'LOC-TEST-A',mode:'optional'},{relation:'related',target_id:'FAC-TEST-GUILD'},rel('NPC-TEST-MARIT'),rel('NPC-TEST-EWAN')];
 const made=plan([shopRec('SHOP-TEST-A',refs),shopRec('SHOP-TEST-B',[rel('NPC-TEST-CLERK')]),shopRec('SHOP-TEST-C',[])]);
 const [s,v,c]=made.writes.shops;
 assert.deepEqual(s.merchantNpcIds,['NPC-TEST-MARIT','NPC-TEST-EWAN']);assert.equal(s.locationId,'LOC-TEST-A');assert.deepEqual(v.merchantNpcIds,['NPC-TEST-CLERK']);assert.equal('merchantNpcIds' in c,false);
 assert.equal(plan([shopRec('SHOP-TEST-C',[rel('NPC-TEST-X')])],{shops:[c]}).results[0].result,'kept','create mode keeps an existing shop as it is');
 const upd=plan([shopRec('SHOP-TEST-A',[rel('NPC-TEST-OTHER')])],{mode:'update',shops:[s]}).writes.shops[0];
 assert.deepEqual(upd.merchantNpcIds,['NPC-TEST-OTHER']);
 assert.deepEqual(plan([shopRec('SHOP-TEST-A',[])],{mode:'update',shops:[upd]}).writes.shops[0].merchantNpcIds,['NPC-TEST-OTHER'],'omitted: never cleared');
 assert.deepEqual(plan([shopRec('SHOP-TEST-C',[rel('NPC-TEST-NEW')])],{mode:'update',shops:[c]}).writes.shops[0].merchantNpcIds,['NPC-TEST-NEW'],'a later data PR can add them to a shop that exists');
 const second=plan([shopRec('SHOP-TEST-B',[rel('NPC-TEST-CLERK2')])],{mode:'update',shops:[v]}).writes.shops[0];
 assert.deepEqual(second.merchantNpcIds,['NPC-TEST-CLERK2']);
 assert.deepEqual(plan([shopRec('SHOP-TEST-B',[])],{mode:'update',shops:[second]}).writes.shops[0].merchantNpcIds,['NPC-TEST-CLERK2']);
 const linked=normalizeShop({...s,merchantActorUuids:['Actor.keep']});
 assert.deepEqual(plan([shopRec('SHOP-TEST-A',[rel('NPC-TEST-OTHER')])],{mode:'update',shops:[linked]}).writes.shops[0].merchantActorUuids,['Actor.keep'],'the Actor links are untouched by an import');
 const old47={...linked,merchantActorUuids:undefined,merchantActorUuid:'Actor.keep'};
 assert.deepEqual(plan([shopRec('SHOP-TEST-A',[rel('NPC-TEST-OTHER')])],{mode:'update',shops:[old47]}).writes.shops[0].merchantActorUuids,['Actor.keep'],'a 0.47.0 record is carried over as the list');
});
test('a malformed NPC- ref skips that record with a plain message',()=>{
 const r=plan([shopRec('SHOP-TEST-A',[rel('NPC-test-hollis')])]);
 assert.equal(r.results[0].result,'skipped');assert.match(r.results[0].reason,/must be an NPC-\* id/);assert.equal(r.writes.shops.length,0);
});
test('export writes each NPC back as a related ref and a re-import gives the same list; Duplicate starts without Actors or NPC ids',()=>{
 const s=normalizeShop({id:'SHOP-TEST-A',name:'A',merchant:{name:'M'},locationId:'LOC-TEST-A',merchantNpcIds:['NPC-TEST-MARIT','NPC-TEST-EWAN'],merchantActorUuids:['Actor.abc','Actor.def']});
 const other=normalizeShop({id:'SHOP-TEST-B',name:'B',merchant:{name:'M'},merchantNpcIds:['NPC-TEST-CLERK']});
 const {package:pkg}=exportShopsPackage({shops:[s,normalizeShop({id:'SHOP-TEST-N',name:'N',merchant:{name:'M'}}),other]});
 assert.deepEqual(pkg.records[0].refs,[{relation:'located_at',target_id:'LOC-TEST-A',mode:'optional'},rel('NPC-TEST-MARIT'),rel('NPC-TEST-EWAN')]);
 assert.deepEqual(pkg.records[1].refs,[],'no NPC, no ref');assert.deepEqual(pkg.records[2].refs,[rel('NPC-TEST-CLERK')]);
 assert.equal(JSON.stringify(pkg).includes('Actor.'),false,'the world links still stay out of the file');
 const back=plan(pkg.records.map(x=>({...x,shop:x.shop&&{...x.shop,lines:[]}})));
 assert.deepEqual(back.writes.shops[0].merchantNpcIds,['NPC-TEST-MARIT','NPC-TEST-EWAN']);assert.deepEqual(back.writes.shops[2].merchantNpcIds,['NPC-TEST-CLERK']);
 const copy=duplicateShop(s,{taken:['SHOP-TEST-A']});for(const k of ['merchantNpcIds','merchantActorUuids','merchantActorUuid'])assert.equal(k in copy,false,k);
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
const mkActor=(id,name,sourceId)=>{const a={id,name,type:'npc',flags:sourceId?{'ashen-gate-manager':{source:{sourceId}}}:{},getFlag:()=>undefined,uuid:`Actor.${id}`,documentName:'Actor',isToken:false,img:`icons/${id}.webp`};actors.push(a);return a;};
for(const [id,n,sid] of [['hol','Hollis','NPC-TEST-HOLLIS'],['bri','Brin','NPC-TEST-BRIN'],['mar','Marit','NPC-TEST-MARIT'],['ewa','Ewan','NPC-TEST-EWAN'],['clk','Clerk','NPC-TEST-CLERK'],['dup','Dup','NPC-TEST-DUP'],['tw1','Twin one','NPC-TEST-TWIN'],['tw2','Twin two','NPC-TEST-TWIN']])mkActor(id,`[TEST] ${n}`,sid);
mkActor('ed','[TEST] Edith (editor note)');mkActor('keep','[TEST] Already linked');mkActor('sh1','[TEST] Shared');
const viewPage=()=>journals.find(j=>j.flags?.[ID]?.store==='shops-player')?.pages??[];
const mod=await import('../scripts/merchant-link.mjs');
const rowsOf=p=>Object.fromEntries(p.rows.map(r=>[r.id,r]));
const importFile=(records)=>api.importShops({manifest:{schema_version:'ag-foundry-import/0.2',package_id:'AG-TEST',version:'1.0.0'},records},{mode:'update'});
const tokens=()=>game.modules.get(ID).api.shops.merchantTokens;
const links=id=>api.get(id).merchantActorUuids;
let ids;

test('setup: shops through the importer (NPC ids, several for one shop) and the API (editor reference, a 0.47.0 single link)',async()=>{
 await set('playerAccessEnabled',true);await set('shopsEnabled',true);
 const r=await importFile([
  shopRec('SHOP-TEST-HOLLIS',[rel('NPC-TEST-HOLLIS')]),
  shopRec('SHOP-TEST-SOFT',[rel('NPC-TEST-MARIT'),rel('NPC-TEST-EWAN'),rel('NPC-TEST-GHOST')],{shop:{merchant_name:'[TEST] Marit and Ewan',lines:[]}}),
  shopRec('SHOP-TEST-BRIN',[rel('NPC-TEST-BRIN')]),
  shopRec('SHOP-TEST-GROUP',[],{shop:{merchant_name:'[TEST] Two Sisters',lines:[]}}),
  shopRec('SHOP-TEST-GHOST',[rel('NPC-TEST-GHOST')]),
  shopRec('SHOP-TEST-TWIN',[rel('NPC-TEST-TWIN')]),
  shopRec('SHOP-TEST-DUP1',[rel('NPC-TEST-DUP')]),
  shopRec('SHOP-TEST-DUP2',[rel('NPC-TEST-DUP')]),
  shopRec('SHOP-TEST-CLERK',[rel('NPC-TEST-CLERK')]),
 ]);
 assert.deepEqual(r.map(x=>x.result),Array(9).fill('created'));
 assert.deepEqual(api.get('SHOP-TEST-SOFT').merchantNpcIds,['NPC-TEST-MARIT','NPC-TEST-EWAN','NPC-TEST-GHOST']);
 await api.create({name:'[TEST] Edith Wares',merchant:{name:'[TEST] Edith',actor:{uuid:'Actor.ed',id:'ed',name:'[TEST] Edith'}}});
 await api.create({name:'[TEST] Compendium Wares',merchant:{name:'[TEST] X',actor:{uuid:'Compendium.pk.Actor.zzz',id:'zzz',name:'X'}}});
 await api.create({name:'[TEST] Owner Wares',merchant:{name:'[TEST] Shared'},merchantActorUuid:'Actor.keep'});
 await api.create({name:'[TEST] Shared Wares',merchant:{name:'[TEST] S',actor:{uuid:'Actor.keep',id:'keep',name:'[TEST] Already linked'}}});
 ids=Object.fromEntries(api.list().map(s=>[s.name,s.id]));
 assert.deepEqual(links(ids['[TEST] Owner Wares']),['Actor.keep'],'created from the old single field, stored as the list');
 assert.equal('merchantActorUuid' in api.get(ids['[TEST] Owner Wares']),false);
});
test('the editor: add Actors one by one, a second shop may not take one, remove one or all',async()=>{
 const app={shopDraft:{id:'SHOP-TEST-BRIN',merchant:{}}};
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.mar'}),'Actor.mar');
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.ewa'}),'Actor.ewa');
 assert.deepEqual(app.shopDraft.merchantActorUuids,['Actor.mar','Actor.ewa']);assert.equal(app.shopDirty,true);
 await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.mar'});assert.deepEqual(app.shopDraft.merchantActorUuids,['Actor.mar','Actor.ewa'],'adding the same Actor twice changes nothing');
 assert.equal(await shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.keep'}),null);assert.match(notes.at(-1)[1],/already runs \[TEST\] Owner Wares/);
 const html=shopsMod.tokenLinkFieldHTML(app.shopDraft);
 assert.match(html,/Merchant actors \(tokens\)/);assert.equal((html.match(/data-action="shop-link-remove"/g)||[]).length,2,'a removable chip per Actor');
 await shopsMod.handleShops(app,'shop-link-remove',{dataset:{uuid:'Actor.mar'}},{render:async()=>{},root:null});
 assert.deepEqual(app.shopDraft.merchantActorUuids,['Actor.ewa']);
 await shopsMod.handleShops(app,'shop-link-clear',{dataset:{}},{render:async()=>{},root:null});
 assert.equal(app.shopDraft.merchantActorUuids,undefined);
 await as(alice,()=>assert.rejects(()=>shopsMod.linkMerchantActor(app,{type:'Actor',uuid:'Actor.mar'}),/GM only/));
 // nothing was saved: Brin still has no links
 assert.equal(links('SHOP-TEST-BRIN'),undefined);
});
test('preview writes nothing; it lists each shop with its Actors, their source and the reason for anything left out',async()=>{
 const before=JSON.stringify(api.list());
 const p=await tokens().autoLink();
 assert.equal(JSON.stringify(api.list()),before,'a preview never writes');
 const r=rowsOf(p);
 assert.deepEqual([r['SHOP-TEST-HOLLIS'].status,r['SHOP-TEST-HOLLIS'].actors.map(a=>[a.name,a.source])],['ready',[['[TEST] Hollis','npc-id']]]);
 assert.deepEqual([r['SHOP-TEST-SOFT'].status,r['SHOP-TEST-SOFT'].actors.map(a=>a.name)],['ready',['[TEST] Marit','[TEST] Ewan']],'both people of the one shop');
 assert.deepEqual(r['SHOP-TEST-SOFT'].notes,['NPC NPC-TEST-GHOST is not in this world.']);
 assert.deepEqual([r['SHOP-TEST-BRIN'].status,r['SHOP-TEST-CLERK'].status,r['SHOP-TEST-CLERK'].kind],['ready','ready','shop']);
 const edith=p.rows.find(x=>x.name==='[TEST] Edith Wares');assert.deepEqual([edith.status,edith.actors[0].source,edith.actors[0].uuid],['ready','editor','Actor.ed']);
 assert.equal(r['SHOP-TEST-GROUP'].reason,'No NPC id on this shop.');assert.equal(r['SHOP-TEST-GHOST'].reason,'NPC not in this world.');
 assert.equal(p.rows.find(x=>x.name==='[TEST] Compendium Wares').status,'unmatched');
 assert.equal(r['SHOP-TEST-TWIN'].status,'skipped');
 for(const id of ['SHOP-TEST-DUP1','SHOP-TEST-DUP2'])assert.equal(r[id].status,'skipped',`${id}: two shops, one Actor: neither is linked`);
 assert.equal(p.rows.find(x=>x.name==='[TEST] Shared Wares').status,'skipped');assert.match(p.rows.find(x=>x.name==='[TEST] Shared Wares').reason,/\[TEST\] Already linked already runs \[TEST\] Owner Wares\./);
 assert.equal(p.linked,1);assert.deepEqual(p.summary,{ready:5,actors:6,skipped:4,unmatched:3,linked:1});
 const html=mod.maintenanceView({linkPlan:{...p,ticked:new Set(p.rows.filter(r=>r.status==='ready').map(r=>r.id))}});
 for(const t of ['Ready to link · 5','Skipped · 4','Not matched · 3','No NPC id on this shop.','NPC not in this world.','saved in the shop editor','Actor: [TEST] Marit (NPC id)','Actor: [TEST] Ewan (NPC id)','NPC NPC-TEST-GHOST is not in this world.','1 already linked shop is left as it is'])assert.ok(html.includes(t),t);
 assert.equal((html.match(/data-merchant-pick/g)||[]).length,5,'only ready rows have a checkbox');
});
test('GM only, in the API itself: a player is refused for the preview and for apply',async()=>{
 for(const arg of [undefined,{apply:true},{apply:true,ids:['SHOP-TEST-HOLLIS']}])await as(alice,()=>assert.rejects(()=>tokens().autoLink(arg),/GM only/));
 assert.equal(links('SHOP-TEST-HOLLIS'),undefined);
});
test('apply links only the ticked ready rows; a ticked row that is not ready is reported and left alone',async()=>{
 await trade.syncPlayerView();
 const idx=()=>JSON.parse(viewPage().find(p=>p.flags[ID].merchantIndex).flags[ID].merchantIndex);
 assert.deepEqual(idx(),['Actor.keep']);
 const r=await tokens().autoLink({apply:true,ids:['SHOP-TEST-HOLLIS','SHOP-TEST-SOFT','SHOP-TEST-CLERK','SHOP-TEST-TWIN','SHOP-TEST-NOPE']});
 assert.deepEqual(r.linked.map(x=>x.id).sort(),['SHOP-TEST-CLERK','SHOP-TEST-HOLLIS','SHOP-TEST-SOFT']);
 assert.deepEqual(r.linked.find(x=>x.id==='SHOP-TEST-SOFT').actors.map(a=>a.uuid),['Actor.mar','Actor.ewa']);
 assert.deepEqual(r.skipped.map(x=>x.id).sort(),['SHOP-TEST-NOPE','SHOP-TEST-TWIN']);
 assert.deepEqual(links('SHOP-TEST-HOLLIS'),['Actor.hol']);assert.deepEqual(links('SHOP-TEST-SOFT'),['Actor.mar','Actor.ewa']);assert.deepEqual(links('SHOP-TEST-CLERK'),['Actor.clk']);
 assert.equal('merchantActorUuid' in api.get('SHOP-TEST-SOFT'),false);
 for(const id of ['SHOP-TEST-BRIN','SHOP-TEST-TWIN'])assert.equal(links(id),undefined,`${id} was not ticked or not ready`);
 assert.deepEqual(idx(),['Actor.clk','Actor.ewa','Actor.hol','Actor.keep','Actor.mar'],'the players\' index page follows the new links, both of Soft Goods\' Actors');
 await as(alice,()=>assert.deepEqual([...trade.merchantIndex()],['Actor.clk','Actor.ewa','Actor.hol','Actor.keep','Actor.mar']));
 for(const leak of ['Hollis','SHOP-TEST'])assert.equal(JSON.stringify(viewPage().find(p=>p.flags[ID].merchantIndex).flags[ID]).includes(leak),false,leak);
});
test('either of a shop\'s Actors opens that shop for a player; the GM HUD finds it too',async()=>{
 await api.present('SHOP-TEST-SOFT',{mode:'all'});await trade.syncPlayerView();
 for(const id of ['mar','ewa']){
  assert.equal(mt.linkedRecord(actors.get(id)).id,'SHOP-TEST-SOFT');
  await as(alice,async()=>{assert.equal(mt.handleTokenDoubleClick({actor:actors.get(id)}),true);await new Promise(r=>setTimeout(r,0));});
  const w=windows.find(x=>x.rendered);assert.equal(w?.shopId,'SHOP-TEST-SOFT',`${id}'s token opened the shop`);await w.close();
 }
 await api.stopShowing('SHOP-TEST-SOFT');await trade.syncPlayerView();
});
test('re-running is idempotent; links are only added; leaving out ids links every remaining ready row',async()=>{
 const again=await tokens().autoLink({apply:true,ids:['SHOP-TEST-HOLLIS','SHOP-TEST-SOFT','SHOP-TEST-CLERK']});
 assert.deepEqual(again.linked,[]);assert.deepEqual(links('SHOP-TEST-SOFT'),['Actor.mar','Actor.ewa']);
 assert.deepEqual(links(ids['[TEST] Owner Wares']),['Actor.keep'],'a link the GM made is never touched');
 assert.equal((await tokens().autoLink()).rows.some(x=>x.id==='SHOP-TEST-HOLLIS'),false,'a linked shop is not offered again');
 const all=await tokens().autoLink({apply:true});
 assert.deepEqual(all.linked.map(x=>x.id).sort(),['SHOP-TEST-BRIN',ids['[TEST] Edith Wares']].sort());
 assert.deepEqual(links(ids['[TEST] Edith Wares']),['Actor.ed']);
 const third=await tokens().autoLink({apply:true});assert.deepEqual(third.linked,[],'nothing new the third time');
 const left=await tokens().autoLink();assert.ok(left.rows.every(r=>r.status!=='ready'));assert.equal(left.summary.ready,0);
 for(const id of ['SHOP-TEST-TWIN','SHOP-TEST-DUP1','SHOP-TEST-DUP2'])assert.equal(links(id),undefined);
});
test('a later data update adds a person to a linked shop: only the new Actor is offered, the old ones stay in order',async()=>{
 mkActor('lat','[TEST] Late','NPC-TEST-LATE');
 await importFile([shopRec('SHOP-TEST-SOFT',[rel('NPC-TEST-MARIT'),rel('NPC-TEST-EWAN'),rel('NPC-TEST-LATE')],{shop:{merchant_name:'[TEST] Marit and Ewan',lines:[]}})]);
 const p=await tokens().autoLink(),row=rowsOf(p)['SHOP-TEST-SOFT'];
 assert.deepEqual(row.actors.map(a=>a.uuid),['Actor.lat']);
 await tokens().autoLink({apply:true,ids:['SHOP-TEST-SOFT']});
 assert.deepEqual(links('SHOP-TEST-SOFT'),['Actor.mar','Actor.ewa','Actor.lat']);
});
test('a hand-made link is kept; the Manager flag is read as a plain property (no getFlag)',async()=>{
 const g=await api.create({name:'[TEST] Guard Post',merchant:{name:'[TEST] Guard'},merchantNpcIds:['NPC-TEST-GUARD'],merchantActorUuids:['Actor.sh1']});
 mkActor('grd','[TEST] Guard','NPC-TEST-GUARD');
 const r=await tokens().autoLink({apply:true,ids:[g.id]});assert.equal(r.linked.length,1);assert.deepEqual(links(g.id),['Actor.sh1','Actor.grd'],'added after the Actor the GM chose');
});
test('a shop saved with a bad NPC id list is refused with a plain message',async()=>{
 await assert.rejects(()=>api.create({name:'[TEST] Bad',merchant:{name:'x'},merchantNpcIds:['hollis']}),/must be an NPC-\* id/);
 await assert.rejects(()=>api.create({name:'[TEST] Bad2',merchant:{name:'x'},merchantNpcIds:'NPC-A'}),/must be a list/);
});

// ---- Shops → Maintenance ----
test('Maintenance view: the action, then the preview with ticked rows; Link n counts the ticked rows',async()=>{
 await api.create({name:'[TEST] Late Wares',merchant:{name:'[TEST] Late'},merchantNpcIds:['NPC-TEST-LATER']});
 mkActor('ltr','[TEST] Later','NPC-TEST-LATER');
 const app={linkPlan:null};
 const idle=mod.maintenanceView(app);
 assert.match(idle,/data-action="shop-merchants-open"[^>]*>[\s\S]*Link merchant actors…/);assert.equal(mod.maintenanceFooter(app),null);
 assert.doesNotMatch(idle,/Utilities data|Nothing to copy|shop-merchants-legacy/,'no Utilities data section without Utilities shop data');
 const render=async()=>{};
 assert.equal(await mod.handleMerchantLink(app,'shop-merchants-open',{render}),true);
 assert.equal(app.linkPlan.ticked.size,1);
 const html=mod.maintenanceView(app);
 assert.match(html,/\[TEST\] Late Wares/);assert.match(html,/Actor: \[TEST\] Later \(NPC id\)/);assert.match(html,/data-merchant-pick/);
 assert.match(mod.maintenanceFooter(app),/shop-merchants-cancel[\s\S]*Link 1/);
 app.linkPlan.ticked.clear();assert.match(mod.maintenanceFooter(app),/data-action="shop-merchants-apply"[^>]*disabled/);
 assert.equal(await mod.handleMerchantLink(app,'shop-merchants-apply',{render}),true);
 const late=()=>api.list().find(s=>s.name==='[TEST] Late Wares');
 assert.equal(late().merchantActorUuids,undefined,'nothing ticked, nothing linked');
 app.linkPlan.ticked.add(late().id);notes.length=0;
 await mod.handleMerchantLink(app,'shop-merchants-apply',{render});
 assert.deepEqual(late().merchantActorUuids,['Actor.ltr']);assert.equal(app.linkPlan,null);
 assert.deepEqual(notes.find(n=>n[0]==='info'),['info','Linked 1 shop to its Actors.']);
 await mod.handleMerchantLink(app,'shop-merchants-open',{render});
 assert.equal(app.linkPlan.ticked.size,0);
 await mod.handleMerchantLink(app,'shop-merchants-cancel',{render});assert.equal(app.linkPlan,null);
 assert.equal(await mod.handleMerchantLink(app,'shop-new',{render}),false);
});
test('the Maintenance sub-tab and footer belong to the GM only; players have no Shops management view or action',async()=>{
 const app={shopSub:'maintenance',linkPlan:null,shopSearch:'',shopSort:'location'};
 assert.match(shopsMod.shopsView(app),/Link merchant actors…/);assert.equal(shopsMod.shopsView({...app,shopSub:'list'}).includes('shop-merchants-open'),false);
 await as(alice,async()=>{
  assert.equal(shopsMod.shopsView(app),'');assert.equal(shopsMod.shopsFooter(app),null);
  await assert.rejects(()=>shopsMod.handleShops(app,'shop-merchants-open',{},{render:async()=>{},root:null}),/GM only/);
 });
});
test('ticking a row updates the Link button in place (no redraw)',()=>{
 const listeners=[];const box={checked:true,dataset:{merchantPick:'SHOP-A'},addEventListener:(t,f)=>listeners.push(f)};
 const label={textContent:' Link 2'},btn={disabled:false,lastChild:label};
 const root={querySelectorAll:()=>[box],querySelector:sel=>sel==='[data-action="shop-merchants-apply"]'?btn:null};
 const app={linkPlan:{ticked:new Set(['SHOP-A','SHOP-B']),busy:false},element:root};
 mod.bindMerchantLink(app,root);
 box.checked=false;listeners[0]();assert.deepEqual([...app.linkPlan.ticked],['SHOP-B']);assert.equal(label.textContent,' Link 1');assert.equal(btn.disabled,false);
 app.linkPlan.ticked.delete('SHOP-B');box.dataset.merchantPick='SHOP-B';box.checked=false;listeners[0]();assert.equal(btn.disabled,true);assert.equal(label.textContent,' Link 0');
});
test('0.3.0 smart guess: the editor suggests matching Actors (one click links), never one running another shop; Choose Actor lists them first',async()=>{
 mkActor('jed','[TEST] Jedri Coppervane');mkActor('jd2','[TEST] Jedri');
 const app={shopDraft:{id:'SHOP-TEST-JEDRI',name:'[TEST] Jedri\'s Workshop Counter',merchant:{name:'[TEST] Jedri'}}};
 const s=shopsMod.actorSuggestions(app.shopDraft);
 assert.deepEqual(s.map(x=>x.row.uuid),['Actor.jd2','Actor.jed']);
 assert.ok(!s.some(x=>x.row.uuid==='Actor.keep'),'an Actor running another shop is never suggested');
 let html=shopsMod.tokenLinkFieldHTML(app.shopDraft);
 assert.match(html,/<span class="ag-eyebrow" id="agm-link-suggest">Suggested<\/span>/);
 assert.match(html,/data-action="shop-link-suggest"[^>]*data-uuid="Actor\.jd2"/);assert.match(html,/Link \[TEST\] Jedri<\/button>/);
 await shopsMod.handleShops(app,'shop-link-suggest',{dataset:{uuid:'Actor.jd2'}},{render:async()=>{},root:null});
 assert.deepEqual(app.shopDraft.merchantActorUuids,['Actor.jd2']);assert.equal(app.shopDirty,true,'a draft change: Save Changes keeps it');
 assert.deepEqual(shopsMod.actorSuggestions(app.shopDraft).map(x=>x.row.uuid),['Actor.jed'],'a linked Actor leaves the suggestions');
 html=shopsMod.tokenLinkFieldHTML({id:'SHOP-TEST-NONE',name:'[TEST] Nobody Here',merchant:{name:'[TEST] Zzyzx'}});
 assert.doesNotMatch(html,/agm-merchant__suggest/,'no guess, no Suggested row');
 const {merchantActorOptions}=await import('../scripts/keyboard-add.mjs');
 const opts=merchantActorOptions(game.actors,['Actor.jed']);
 assert.deepEqual(opts[0],{value:'Actor.jed',label:'Suggested: [TEST] Jedri Coppervane (NPC)'},'the guess first, so it is the one already chosen');
 assert.equal(opts.filter(o=>o.value==='Actor.jed').length,1,'listed once');
 assert.equal(opts.length,merchantActorOptions(game.actors).length);
});
test('0.4.0 shops.forActor: the shop an Actor runs (Actor, token Actor or uuid), null otherwise; GM only',async()=>{
 const sh=game.modules.get(ID).api.shops;
 assert.equal(typeof sh.forActor,'function');assert.equal(typeof sh.edit,'function');
 const owner=api.list().find(s=>(s.merchantActorUuids??[]).includes('Actor.keep'));
 assert.ok(owner,'fixture: a shop runs Actor.keep');
 assert.equal(sh.forActor('Actor.keep')?.id,owner.id);
 const sum=sh.forActor('Actor.keep').summary;assert.equal(typeof sum.shown,'string');assert.equal(typeof sum.cash,'string');assert.ok(Array.isArray(sum.lines));
 assert.equal(sh.forActor(actors.find(a=>a.id==='keep'))?.id,owner.id);
 assert.equal(sh.forActor({isToken:true,uuid:'Scene.s.Token.t.Actor.keep',baseActor:actors.find(a=>a.id==='keep'),token:{baseActor:actors.find(a=>a.id==='keep')}})?.id,owner.id,'an unlinked token\'s Actor reads as its sidebar Actor');
 assert.equal(sh.forActor('Actor.nobody'),null);assert.equal(sh.forActor(null),null);
 await as(alice,()=>assert.throws(()=>sh.forActor('Actor.keep'),/GM only/));
});
