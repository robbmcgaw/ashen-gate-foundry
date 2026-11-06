/* ---- 0.17.0: the GM's Shops tab (design §2–4, brief 2). Shops are GM data: one Journal, "Merchants Shops (GM Data)",
   no player permission, found by flags.ashen-gate-merchants.store = 'shops-gm' and created on the first save. One page
   per shop holds the record (flags.<id>.shop) and its log (flags.<id>.log); one page holds retiredIds and lists.
   Every API call checks GM inside the API. 0.18.0: presenting and buying live in shop-buy.mjs, which uses the storage
   helpers exported here. ---- */
import {ID,escapeHTML as E,COIN_LABELS,CP_VALUE,coinChoices,shownCoins,strandedElectrum,coinsText,normalizeShop,normalizeLine,normalizePurse,
 priceToCp,shopIdFromName,validId,SHOPS_CONTRACT,SHOP_SORTS,SHOP_BUY_TYPES,SHOP_LOG_CAP,listShops,shopPlace,initials,lineFromItem,lineRepeats,
 duplicateShop,restockLines,placeIdSet,shopsAtPlaces,planShopPurseAdjust,shopLogEntry,MERCHANT_NAME_MAX,SHOP_FLAVOUR_MAX,LINE_FLAVOUR_MAX,coinStripHTML,coinChipsHTML,isSettlementLocation,groupByCategory,
 merchantActorRef,SETTLEMENT_WORDS,assertMerchantLinkFree,merchantActorUuidOf,merchantActorUuidsOf,merchantLinkOwner} from './core.mjs';
import {electrumOn} from './electrum.mjs';
import {itemButton} from './item-tips.mjs';
import {shopsFolderId} from './folder-nesting.mjs';
import {confirmDialog,confirmDanger,formDialog} from './ag-dialogs.mjs';
import {subTabs,tabPanelAttrs,fileButton,bindFileButtons} from './ag-html.mjs';
import {tip,icon,button,emptyState} from './ui-parts.mjs';
import {pickShopItems,pickMerchantActor} from './keyboard-add.mjs';
import {readDrop,resolveItemDrop,bundleOf} from './ag-item-drop.mjs';
import {servicesAll,servicesApi,serviceSettingsHTML,serviceType,typeLabel as serviceTypeLabel,UNKNOWN_TYPE} from './services.mjs';
import {listsView,listsFooter,bindLists,handleLists} from './merchant-lists.mjs';
import {importView,importFooter,bindImport,handleImport,openImportFile} from './shop-import.mjs';
import {maintenanceView,maintenanceFooter,bindMerchantLink,handleMerchantLink} from './merchant-link.mjs';

export const STORE='shops-gm',JOURNAL_NAME='Merchants Shops (GM Data)';
const isGM=()=>Boolean(game.user?.isGM);
const gmOnly=()=>{if(!isGM())throw Error('GM only.');};
const electrumEnabled=()=>electrumOn();
export const randomId=()=>foundry.utils?.randomID?.(16)??Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b%62]).join('');
const clone=v=>structuredClone(v);

/* ---------- Storage ---------- */
let queue=Promise.resolve();
/** One write at a time, so two changes never read the same record. */
export const queueShops=run=>{const next=queue.then(run);queue=next.catch(()=>{});return next;};
export const shopsJournal=()=>[...(game.journal??[])].find(j=>j?.flags?.[ID]?.store===STORE)??null;
let creating=null;
/** Finds the GM Data journal, or creates it (no player permission). Safe to run again: found by flag, never by name. */
async function ensureJournal(){
 const found=shopsJournal();if(found)return found;
 creating??=shopsFolderId().then(folder=>JournalEntry.create({name:JOURNAL_NAME,folder,ownership:{default:CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE??0},flags:{[ID]:{store:STORE}}})).finally(()=>{creating=null;});
 const made=await creating;
 const j=shopsJournal()??made;if(!j)throw Error('Could not create the Merchants Shops journal.');
 return j;
}
const pagesOf=j=>[...(j?.pages??[])];
const shopPage=(id,j=shopsJournal())=>pagesOf(j).find(p=>p?.flags?.[ID]?.shop?.id===id)??null;
const metaPage=(j=shopsJournal())=>pagesOf(j).find(p=>p?.flags?.[ID]?.meta)??null;
export const readAll=()=>pagesOf(shopsJournal()).map(p=>p.flags?.[ID]?.shop).filter(s=>s&&typeof s==='object'&&s.id);
export const readMeta=()=>{const m=metaPage()?.flags?.[ID]?.meta??{};return {retiredIds:Array.isArray(m.retiredIds)?[...m.retiredIds]:[],lists:Array.isArray(m.lists)?clone(m.lists):[]};};
const pageText='<p>Merchants shop data (GM only). Edit it in Merchants → Shops.</p>';
/** Replaces our flags on a page (recursive: false, so coins and keys a record no longer has don't linger). */
async function writeFlags(page,ours,extra={}){
 const flags={...(page._source?.flags??page.flags??{}),[ID]:{...(page.flags?.[ID]??{}),...ours}};
 await page.update({...extra,flags},{recursive:false});
}
export async function writeShop(record,{log=null}={}){
 const j=await ensureJournal(),page=shopPage(record.id,j);
 if(page){await writeFlags(page,{shop:record,...(log?{log}:{})},{name:record.name});return;}
 await j.createEmbeddedDocuments('JournalEntryPage',[{name:record.name,type:'text',text:{content:pageText},flags:{[ID]:{shop:record,log:log??[]}}}]);
}
export async function writeMeta(meta){
 const j=await ensureJournal(),page=metaPage(j);
 if(page){await writeFlags(page,{meta});return;}
 await j.createEmbeddedDocuments('JournalEntryPage',[{name:'Shop lists and retired ids',type:'text',text:{content:pageText},flags:{[ID]:{meta}}}]);
}
/* 0.20.0: a service is stored like a shop (same journal, one page each) under flags.<id>.service. */
const servicePage=(id,j=shopsJournal())=>pagesOf(j).find(p=>p?.flags?.[ID]?.service?.id===id)??null;
export const readServices=()=>pagesOf(shopsJournal()).map(p=>p.flags?.[ID]?.service).filter(s=>s&&typeof s==='object'&&s.id);
export async function writeService(record,{log=null}={}){
 const j=await ensureJournal(),page=servicePage(record.id,j);
 if(page){await writeFlags(page,{service:record,...(log?{log}:{})},{name:record.name});return;}
 await j.createEmbeddedDocuments('JournalEntryPage',[{name:record.name,type:'text',text:{content:pageText},flags:{[ID]:{service:record,log:log??[]}}}]);
}
export const deleteServicePage=id=>servicePage(id)?.delete();
/** 0.22.0: a service's own log (bank exchanges) on its GM Data page. Players never get that page. Run inside queueShops. */
export const serviceLogOf=id=>{const l=servicePage(id)?.flags?.[ID]?.log;return Array.isArray(l)?l:[];};
export async function appendServiceLog(id,entry){
 const page=servicePage(id);if(!page)throw Error('That service no longer exists.');
 await writeFlags(page,{log:[...serviceLogOf(id),entry].slice(-SHOP_LOG_CAP)});
}
export const logOf=id=>{const l=shopPage(id)?.flags?.[ID]?.log;return Array.isArray(l)?l:[];};
export const appendLog=(id,entry)=>[...logOf(id),entry].slice(-SHOP_LOG_CAP);

/* ---------- Locations (optional partner) ---------- */
export function locationsApi(){const m=game.modules?.get?.('ashen-gate-locations');const a=m?.active?m.api:null;return typeof a?.listLocations==='function'?a:null;}
/** id → {name, parentLocationId}; empty when Locations is not active or refuses. */
export function locationMap(){try{return new Map((locationsApi()?.listLocations()??[]).filter(l=>l?.id).map(l=>[l.id,l]));}catch{return new Map();}}
/** 0.24.0: the Locations records that are settlements (core.isSettlementLocation), A–Z; [] without Locations. */
export function settlements(){const api=locationsApi();if(!api)return [];return [...locationMap().values()].filter(l=>isSettlementLocation(l,{api})).sort((a,b)=>String(a.name).localeCompare(String(b.name)));}
const isTown=()=>{const api=locationsApi();return l=>isSettlementLocation(l,{api});};
const placeOf=(s,locations)=>shopPlace(s,locations,{isSettlement:isTown()});

/* ---------- Drops (shared ag-item-drop helper; the shop editor takes folders) ---------- */
const asDrop=raw=>{
 const x=typeof raw==='string'?{uuid:raw}:raw;
 return x?.uuid&&!x.type?{...x,type:/(^|\.)Folder\./.test(x.uuid)?'Folder':'Item'}:x;
};
async function nameOf(x){let doc=null;try{doc=x?.uuid?await fromUuid(x.uuid):null;}catch{doc=null;}return doc?.name??x?.name??x?.uuid??x?.type??'Unknown';}
/**
 * Items from drop data: an Item (sheet, Items sidebar, compendium), a Folder of Items (sub-folders too), a uuid, or a
 * list of them. Anything else is skipped with the shared reason. A container comes with its contents (from its own
 * pack for a compendium container); an item inside a container that is also dropped comes with that container, not
 * on its own line. Nothing is changed at the source.
 */
export async function itemsFromDrop(input){
 const out=[],skipped=[];
 for(const raw of [].concat(input??[])){
  const x=asDrop(raw),r=await resolveItemDrop(x,{folders:true});
  if(r.ok)out.push(...r.items);else skipped.push({name:await nameOf(x),reason:r.reason});
 }
 const ids=new Set(out.map(i=>i.id));
 const items=[];
 for(const item of out.filter((i,n)=>out.indexOf(i)===n)){
  if(item.system?.container&&ids.has(item.system.container))continue;
  items.push({item,contents:(await bundleOf(item)).slice(1)});
 }
 return {items,skipped};
}
/** New lines for `lines`: each item's own price, unlimited stock; `added` notes a repeat ("Already in this shop"). */
function linesFor(found,lines){
 const next=[...lines],added=[];let sort=Math.max(0,...lines.map(l=>Number(l.sort)||0));
 for(const {item,contents} of found){
  const line=lineFromItem(item.toObject(),contents.map(c=>c.toObject()),{randomId,uuid:item.uuid??null,electrum:electrumEnabled(),sort:sort+=10});
  added.push({lineId:line.lineId,name:item.name,contents:contents.length,repeat:lineRepeats(next,line)});next.push(line);
 }
 return {lines:next,added};
}

/* ---------- API (contract ag-merchants-shops/1). Every call is GM only. ---------- */
/** 0.47.0: every shop and service, for the one-Actor-one-shop rule of merchant tokens. */
const allLinkable=()=>[...readAll(),...readServices()];
export function mustGet(id){const s=readAll().find(x=>x.id===id);if(!s)throw Error('That shop no longer exists.');return s;}
const stamp=()=>({updatedAt:Date.now(),updatedBy:game.user?.id??null});
const withLines=data=>({...data,lines:(Array.isArray(data?.lines)?data.lines:[]).map(l=>normalizeLine(l,{randomId}))});
export const norm=data=>normalizeShop(withLines(data),{electrum:electrumEnabled()});
function list({search='',sort='location'}={}){gmOnly();return listShops(readAll(),{search,sort,locations:locationMap(),isSettlement:isTown()}).flatMap(g=>g.shops).map(clone);}
/** 0.35.0: GM only. The shops and services linked to a place, optionally with the places inside it (for Locations' "Shops here"). */
function atPlace(locationId,{includeChildren=false}={}){gmOnly();return shopsAtPlaces([...readAll(),...servicesAll()],placeIdSet(locationId,locationMap(),includeChildren===true));}
function get(id){gmOnly();const s=readAll().find(x=>x.id===id);return s?clone(s):null;}
async function create(data={}){
 gmOnly();
 return queueShops(async()=>{
  const all=readAll(),meta=readMeta(),taken=all.map(s=>s.id);
  if(data.id!==undefined&&data.id!==null&&data.id!==''){
   if(!validId(data.id,'SHOP'))throw Error('Shop id must be SHOP- and upper-case letters, digits and single hyphens.');
   if(taken.includes(data.id)||meta.retiredIds.includes(data.id))throw Error('That shop id is already used.');
  }
  const id=data.id||shopIdFromName(data.name,taken,'SHOP',meta.retiredIds),now=Date.now();
  const purse=data.purse??null;
  const record=norm({...data,id,purse,purseStart:data.purseStart===undefined?purse:data.purseStart,presented:null,rev:0,createdAt:now,...stamp()});
  assertMerchantLinkFree(allLinkable(),record);
  await writeShop(record,{log:[]});
  return clone(record);
 });
}
/** Saves an existing shop. Live state (who it is presented to) and the creation time are kept from the stored record. */
async function save(record={}){
 gmOnly();
 return queueShops(async()=>{
  const old=mustGet(record.id);
  const next=norm({...record,id:old.id,presented:old.presented??null,createdAt:old.createdAt,rev:(Number(old.rev)||0)+1,...stamp()});
  assertMerchantLinkFree(allLinkable(),next);
  await writeShop(next);return clone(next);
 });
}
async function duplicate(id){
 gmOnly();
 return queueShops(async()=>{
  const all=readAll(),meta=readMeta(),old=all.find(s=>s.id===id);if(!old)throw Error('That shop no longer exists.');
  const copy=norm(duplicateShop(old,{taken:all.map(s=>s.id),retired:meta.retiredIds,userId:game.user?.id??null}));
  await writeShop(copy,{log:[]});return clone(copy);
 });
}
/** Needs {confirm: true}; refused while the shop is shown to players. The id is retired, never reused. */
async function remove(id,{confirm=false}={}){
 gmOnly();
 if(confirm!==true)throw Error('Deleting a shop needs {confirm: true}.');
 return queueShops(async()=>{
  const old=mustGet(id);
  if(old.presented)throw Error('Stop showing this shop to players before you delete it.');
  const meta=readMeta();
  if(!meta.retiredIds.includes(id))meta.retiredIds.push(id);
  await writeMeta(meta);
  await shopPage(id)?.delete();
  return {id,name:old.name};
 });
}
async function addItems(id,input){
 gmOnly();
 const {items,skipped}=await itemsFromDrop(input);
 return queueShops(async()=>{
  const old=mustGet(id),{lines,added}=linesFor(items,old.lines??[]);
  if(added.length){const next=norm({...old,lines,rev:(Number(old.rev)||0)+1,...stamp()});await writeShop(next);}
  return {added,skipped};
 });
}
async function restock(id,lineIds){
 gmOnly();
 return queueShops(async()=>{const old=mustGet(id),next=norm({...old,lines:restockLines(old.lines,lineIds??null),rev:(Number(old.rev)||0)+1,...stamp()});await writeShop(next);return clone(next);});
}
/** op 'add' | 'remove' | 'set' on one coin; never below 0. asStart: the new coins are also what Restock cash goes back to. Logged. */
async function adjustPurse(id,{op,coin,amount,reason='',asStart=false}={}){
 gmOnly();
 return queueShops(async()=>{
  const old=mustGet(id),plan=planShopPurseAdjust({purse:old.purse,op,coin,amount,electrum:electrumEnabled()});
  const next=norm({...old,purse:plan.after,purseStart:asStart?plan.after:old.purseStart,rev:(Number(old.rev)||0)+1,...stamp()});
  const entry=shopLogEntry({id:randomId(),kind:'shop-purse-adjust',shopId:id,before:plan.before,after:plan.after,reason,user:game.user,op,coin,amount:plan.amount,asStart:asStart===true});
  await writeShop(next,{log:appendLog(id,entry)});
  return {shop:clone(next),entry:clone(entry)};
 });
}
/** Gives the shop a purse of `coins` (also its starting cash), or null for none (unlimited cash). Logged. */
async function setPurse(id,coins){
 gmOnly();
 return queueShops(async()=>{
  const old=mustGet(id),purse=normalizePurse(coins,{electrum:electrumEnabled()});
  const next=norm({...old,purse,purseStart:purse?{...purse}:null,rev:(Number(old.rev)||0)+1,...stamp()});
  const entry=shopLogEntry({id:randomId(),kind:'shop-purse-set',shopId:id,before:old.purse??null,after:purse,user:game.user});
  await writeShop(next,{log:appendLog(id,entry)});return clone(next);
 });
}
/** The purse back to its starting cash. Logged. */
async function restockCash(id){
 gmOnly();
 return queueShops(async()=>{
  const old=mustGet(id);if(!old.purse)throw Error('This shop has no coin purse.');
  const start=old.purseStart??Object.fromEntries(Object.keys(old.purse).map(c=>[c,0]));
  const next=norm({...old,purse:{...start},rev:(Number(old.rev)||0)+1,...stamp()});
  const entry=shopLogEntry({id:randomId(),kind:'shop-purse-restock',shopId:id,before:old.purse,after:next.purse,user:game.user});
  await writeShop(next,{log:appendLog(id,entry)});return clone(next);
 });
}
export function shopsApi(){
 return {contract:SHOPS_CONTRACT,sorts:[...SHOP_SORTS],list,atPlace,get,create,save,duplicate,delete:remove,addItems,restock,adjustPurse,setPurse,restockCash,
  log:id=>{gmOnly();mustGet(id);return clone(logOf(id));}};
}

/* ---------- View (GM only). 0.26.0: sub-tabs Shops & services and Merchant lists; an editor opens in place of its
   list (with a back button), with its own tabs Details / Items / Coins & buying. ---------- */
export {tip,icon,button};
const opt=(v,label,sel)=>`<option value="${E(v)}"${String(v)===String(sel)?' selected':''}>${E(label)}</option>`;
export const art=(merchant,cls)=>merchant?.img?`<img class="${cls}" src="${E(merchant.img)}" alt="">`:`<span class="${cls}" aria-hidden="true">${E(initials(merchant?.name))}</span>`;
const SORT_LABELS={location:'Group by settlement',name:'Name',merchant:'Merchant',updated:'Recently changed'};
const typeLabel=t=>{const l=CONFIG?.Item?.typeLabels?.[t];return l?game.i18n.localize(l):String(t||'Other').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase());};
const cashText=s=>s.purse?coinsText(s.purse):'Unlimited cash';

/** 0.18.0: who a shop is shown to, as a badge; '' when it isn't shown. */
export const shownBadge=s=>!s.presented?'':`<span class="ag-badge ag-badge--ok">${icon('fa-eye')} ${s.presented.mode==='all'?'Shown to all players':`Shown to ${s.presented.userIds.length} ${s.presented.userIds.length===1?'player':'players'}`}</span>`;
/** 0.18.0: Present… or, while shown, Open and Stop showing. */
export const presentButtons=s=>s.kind==='service'&&!s.known?'':s.presented?`${button('shop-view','Open',{kind:'sm',ic:'fa-store',attrs:`data-shop="${E(s.id)}" aria-label="Open ${E(s.name)} as players see it"`})}${button('shop-stop','Stop showing',{kind:'sm',ic:'fa-eye-slash',attrs:`data-shop="${E(s.id)}" aria-label="Stop showing ${E(s.name)}"`})}`
 :button('shop-present','Present…',{kind:'sm',ic:'fa-eye',attrs:`data-shop="${E(s.id)}" aria-label="Present ${E(s.name)}"`});
/* 0.32.0: the GM's shop and service list is one line per row (Character Hub convention). Always: picture, name, who it is shown
   to (an icon; the words from 66rem), the chevron, Edit and Present / Open / Stop showing (labels from 72rem, icons below, each with an
   aria-label and tooltip). Columns by the window's content width, last-used first: items or service type 30rem, merchant 38rem, place
   46rem, cash 56rem. The chevron opens, in place, every fact that is not on the line. */
const compactBtn=(action,label,ic,s,{aria,cls=''}={})=>`<button type="button" class="ag-btn ag-btn--sm agm-srow__btn${cls?` ${cls}`:''}" data-action="${action}" data-shop="${E(s.id)}" aria-label="${E(aria)}" ${tip(aria)}>${icon(ic)}<span class="agm-srow__lab ag-sr-only">${E(label)}</span></button>`;
const rowActions=s=>{
 const edit=compactBtn('shop-edit','Edit','fa-pen',s,{aria:`Edit ${s.name}`});
 if(s.kind==='service'&&!s.known)return edit;
 return edit+(s.presented?compactBtn('shop-view','Open','fa-store',s,{aria:`Open ${s.name} as players see it`})+compactBtn('shop-stop','Stop showing','fa-eye-slash',s,{aria:`Stop showing ${s.name}`}):compactBtn('shop-present','Present…','fa-eye',s,{aria:`Present ${s.name}`}));
};
const shownCell=s=>!s.presented?'<span class="agm-sc agm-sc--shown"></span>':`<span class="agm-sc agm-sc--shown"><span class="ag-badge ag-badge--ok" ${tip(s.presented.mode==='all'?'Shown to all players':`Shown to ${s.presented.userIds.length} ${s.presented.userIds.length===1?'player':'players'}`)}>${icon('fa-eye')}<span class="agm-sc__txt ag-sr-only">${s.presented.mode==='all'?'Shown to all players':`Shown to ${s.presented.userIds.length} ${s.presented.userIds.length===1?'player':'players'}`}</span></span></span>`;
/** 0.47.0: a linked merchant token, in words (not colour only). */
const tokenCell=s=>merchantActorUuidsOf(s).length?`<span class="agm-sc agm-sc--token"><span class="ag-badge" ${tip('A token of any of its Actors opens the shop for players while it is shown to them')}>${icon('fa-user-tag')}<span class="agm-sc__txt ag-sr-only"> Merchant token linked</span></span></span>`:'<span class="agm-sc agm-sc--token"></span>';
const pre=(label,html)=>html?`<span class="ag-sr-only">${label}: </span>${html}`:'';
function compactRow(s,{merchant,place,what,cash='',extra='',open=false}){
 const more=`agm-more-${String(s.id).split('').reduce((h,c)=>((h*33)^c.charCodeAt(0))>>>0,5381).toString(36)}`,verb=open?'Hide':'Show';
 const facts=[['Merchant',merchant],['Place',place],[s.kind==='service'?'Type':'Items',what],['Cash',cash],...(merchantActorUuidsOf(s).length?[['Token','Merchant token linked']]:[]),['Shown to',s.presented?(s.presented.mode==='all'?'All players':`${s.presented.userIds.length} ${s.presented.userIds.length===1?'player':'players'}`):'Nobody']].filter(([,v])=>v);
 return `<li class="ag-row agm-shop-row agm-srow${open?' is-open':''}" data-shop-row="${E(s.id)}"><div class="agm-srow__line">${art(s.merchant,'ag-row__icon agm-shop-avatar')}<span class="agm-srow__name ag-row__title" ${tip(s.name)}>${E(s.name)}</span>`
 +`<span class="agm-sc agm-sc--items">${what}</span><span class="agm-sc agm-sc--merchant">${pre('Merchant',merchant)}</span><span class="agm-sc agm-sc--place">${pre('Place',place)}</span><span class="agm-sc agm-sc--cash">${pre('Cash',cash)}</span>${extra}${tokenCell(s)}${shownCell(s)}`
 +`<span class="agm-srow__end"><button type="button" class="ag-btn ag-btn--sm ag-btn--ghost agm-srow__chev" data-shop-more="${E(more)}" aria-expanded="${open}" aria-controls="${E(more)}" aria-label="${verb} details of ${E(s.name)}" ${tip(`${verb} details`)}>${icon('fa-chevron-right')}</button>${rowActions(s)}</span></div>`
 +`<dl class="agm-srow__detail" id="${E(more)}" role="region" aria-label="Details of ${E(s.name)}"${open?'':' hidden'}><div class="agm-srow__full"><dt class="ag-sr-only">Name</dt><dd>${E(s.name)}</dd></div>${facts.map(([k,v])=>`<div><dt>${E(k)}</dt><dd>${v}</dd></div>`).join('')}</dl></li>`;
}
/** 0.20.0: a service in the list: its type (or "Unknown service type", never shown to players) instead of items and cash. */
function serviceRow(s,locations,open){
 const {place}=placeOf(s,locations);
 const unknown=!s.known?`<span class="agm-sc agm-sc--warn"><span class="ag-badge ag-badge--warn">${icon('fa-triangle-exclamation')}<span class="agm-sc__txt ag-sr-only"> ${E(UNKNOWN_TYPE)}</span></span></span>`:'';
 return compactRow(s,{merchant:E(s.merchant?.name??''),place:E(place??''),what:E(serviceTypeLabel(s.service?.type)??''),extra:unknown,open});
}
function shopRow(s,locations,open){
 if(s.kind==='service')return serviceRow(s,locations,open);
 const {place}=placeOf(s,locations),lines=s.lines??[],hidden=lines.filter(l=>l.hidden).length;
 const what=`${lines.length} ${lines.length===1?'item':'items'}${hidden?` · ${hidden} hidden`:''}`;
 // 0.26.0: cash is the purse as coin chips; 0.32.0: it is a column on the line from 56rem and always in the open row.
 const cash=s.purse?`<span class="agm-row-cash">${coinChipsHTML(cashText(s))}</span>`:E(cashText(s));
 return compactRow(s,{merchant:E(s.merchant?.name??''),place:E(place??''),what:E(what),cash,open});
}
function listView(app){
 if(app.shopImport)return importView(app);
 const all=[...readAll(),...servicesAll()],locations=locationMap(),groups=listShops(all,{search:app.shopSearch,sort:app.shopSort,locations,isSettlement:isTown()});
 const shown=groups.reduce((n,g)=>n+g.shops.length,0),nShops=all.filter(s=>s.kind!=='service').length,nSvc=all.length-nShops;
 const count=app.shopSearch.trim()?`${shown} of ${all.length}`:[`${nShops} ${nShops===1?'shop':'shops'}`,...(nSvc?[`${nSvc} ${nSvc===1?'service':'services'}`]:[])].join(' · ');
 // 0.26.0: Sort has a visible label; Import / Export are one group; New Bank (deprecated) is a small ghost button; New shop is the create action.
 const toolbar=`<div class="ag-toolbar"><label class="ag-search">${icon('fa-magnifying-glass')}<input type="search" id="agm-shop-search" placeholder="Search shops, merchants, places or items" value="${E(app.shopSearch)}" aria-label="Search shops"></label><div class="ag-toolbar__filters"><label class="ag-field ag-field--inline agm-shop-sort">Sort<select id="agm-shop-sort">${SHOP_SORTS.map(s=>opt(s,SORT_LABELS[s],app.shopSort)).join('')}</select></label></div><span class="ag-toolbar__count">${E(count)}</span><div class="ag-toolbar__end"><span class="ag-btn-group">${fileButton({label:'Import JSON…',accept:'.json,application/json',className:'ag-btn ag-btn--sm',data:{shopImport:true}})}${button('shop-export','Export',{kind:'sm',ic:'fa-file-export',attrs:tip('Every shop, service and merchant list as one JSON file')})}</span>${button('shop-new-service','New Bank (deprecated)',{kind:'ghost sm',ic:'fa-scale-balanced',attrs:tip('A Bank (deprecated): players change coins in Merchants → Party Fund.')})}${button('shop-new','New shop',{ic:'fa-plus'})}</div></div>`;
 if(!all.length)return toolbar+emptyState('No shops yet','Create one with New shop, then drop items into it, or import shops from a file with Import JSON.',{icon:'fa-store',action:button('shop-new','New shop',{kind:'sm',ic:'fa-plus'})});
 if(!shown)return toolbar+emptyState('Nothing matches','No shop or service name, merchant, place, item or id has that text.',{icon:'fa-magnifying-glass',action:button('shop-clear-search','Clear search',{kind:'sm'})});
 return toolbar+groups.map(g=>`<section class="agm-shop-group">${g.group?`<h3 class="ag-eyebrow">${E(g.group)} · ${g.shops.length}</h3>`:''}<ul class="ag-rows agm-srows">${g.shops.map(s=>shopRow(s,locations,app.shopOpen?.has?.(s.id)===true)).join('')}</ul></section>`).join('');
}

/* Editor draft: the record plus the typed text of each line's price, cost and stock (turned into copper on save). */
const fmt=(cp,coin)=>{const v=cp/CP_VALUE[coin];return String(Number(v.toFixed(3)));};
const shownCoin=c=>c==='ep'&&!electrumEnabled()?'sp':c;
function lineDraft(l){const coin=shownCoin(l.priceCoin);return {...clone(l),_price:fmt(l.priceCp,coin),_coin:coin,_cost:l.costCp===null||l.costCp===undefined?'':fmt(l.costCp,coin),_stock:l.stock===null||l.stock===undefined?'':String(l.stock),_stockEdited:false};}
export function draftFrom(record,{kind='shop'}={}){
 if(kind==='service'||record?.kind==='service'){
  const r=record?clone(record):{id:null,kind:'service',name:'',merchant:{name:'',img:''},locationId:null,flavour:'',gmNotes:'',service:{type:'bank',settings:serviceType('bank').defaults()},known:true};
  return {...r,kind:'service',saved:Boolean(record),service:{type:r.service?.type??'',settings:{...(r.service?.settings??{})}}};
 }
 const r=record?clone(record):{id:null,name:'',merchant:{name:'',img:''},locationId:null,flavour:'',gmNotes:'',purse:null,purseStart:null,showPurse:true,buys:{enabled:false,percent:50,types:[]},lines:[]};
 return {...r,saved:Boolean(record),knownLineIds:(r.lines??[]).map(l=>l.lineId),lines:(r.lines??[]).map(lineDraft),buys:{enabled:r.buys?.enabled===true,percent:r.buys?.percent??50,types:[...(r.buys?.types??[])]}};
}
const lineName=l=>l.item?.name||'Unnamed item';
/** The merchant as saved: name, art and (0.24.0) the Actor reference note, when there is one. */
const merchantRecord=m=>{const actor=merchantActorRef(m?.actor);return {name:m?.name??'',img:m?.img??'',...(actor?{actor}:{})};};
/**
 * 0.24.0: the merchant from a dropped Actor: its name and portrait (its token art when the portrait is Foundry's
 * default), and the Actor's uuid, id and name as a reference note only.
 */
export function merchantFromActor(merchant,actor){
 const portrait=String(actor?.img??''),token=String(actor?.prototypeToken?.texture?.src??'');
 const img=portrait&&!/mystery-man\.(svg|webp|png)$/.test(portrait)?portrait:token||portrait;
 return {...(merchant??{}),name:String(actor?.name??'').slice(0,MERCHANT_NAME_MAX),img,actor:merchantActorRef({uuid:actor?.uuid??null,id:actor?.id??null,name:actor?.name??''})};
}
/** The record a draft saves as. Throws a plain message naming the item when a price, cost or stock can't be kept. */
export function recordFrom(d){
 if(d.kind==='service'){const {saved,known,lines,knownLineIds,...rest}=d;return {...rest,merchant:merchantRecord(d.merchant),service:{type:d.service.type,settings:{...d.service.settings}}};}
 const lines=d.lines.map(l=>{
  const {_price,_coin,_cost,_stock,_stockEdited,...line}=l;let priceCp,costCp,stock;
  try{priceCp=priceToCp({value:String(_price).trim()===''?0:_price,denomination:_coin});}catch(e){throw Error(`${lineName(l)}: ${e.message}`);}
  try{costCp=String(_cost).trim()===''?null:priceToCp({value:_cost,denomination:_coin});}catch(e){throw Error(`${lineName(l)} cost: ${e.message}`);}
  const s=String(_stock).trim();stock=s===''?null:Number(s);
  if(stock!==null&&(!Number.isInteger(stock)||stock<0))throw Error(`${lineName(l)}: stock must be a whole number from 0, or blank for unlimited.`);
  return {...line,priceCp,priceCoin:_coin,costCp,stock,stockStart:_stockEdited?stock:line.stockStart===undefined?stock:line.stockStart};
 });
 const percent=Number(d.buys.percent);
 const {saved,knownLineIds,...rest}=d;
 return {...rest,merchant:merchantRecord(d.merchant),buys:{enabled:d.buys.enabled===true,percent:Number.isFinite(percent)?percent:d.buys.percent,types:[...d.buys.types]},lines};
}

function purseSection(d,saved){
 const ep=electrumEnabled(),has=Boolean(d.purse),live=Boolean(saved?.purse);
 const strip=has?coinStripHTML(d.purse,ep):'';
 const start=has&&d.purseStart?`<p class="ag-field__hint">Starting cash (Restock cash goes back to it): ${coinChipsHTML(coinsText(d.purseStart))}</p>`:'';
 const actions=has?`<div class="ag-btn-group">${button('shop-purse-adjust','Add / Remove / Set…',{kind:'sm',ic:'fa-coins',disabled:!live})}${button('shop-purse-restock','Restock cash',{kind:'sm',ic:'fa-rotate-left',disabled:!live})}</div>${live?'':'<p class="ag-field__hint">Save the shop to change its coins.</p>'}`:'';
 return `<section class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Merchant's coins</h3></div>
 <label class="ag-field ag-field--inline"><input type="checkbox" role="switch" data-shop-field="hasPurse"${has?' checked':''}> This shop has its own coin purse</label>
 <p class="ag-field__hint">${has?'Buyers\' coins go in and change comes out of it. If it can\'t make change, the buyer pays the exact amount or the sale is refused.':'Off: the merchant always has change and takings are not counted (unlimited cash).'}</p>
 ${strip}${start}${actions}
 ${has?`<label class="ag-field ag-field--inline"><input type="checkbox" role="switch" data-shop-field="showPurse"${d.showPurse!==false?' checked':''}> Show merchant's coins to players</label>`:''}</section>`;
}
function buysSection(d){
 const types=new Set(d.buys.types);
 return `<section class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Buys from players</h3></div>
 <label class="ag-field ag-field--inline"><input type="checkbox" role="switch" data-shop-field="buysEnabled"${d.buys.enabled?' checked':''}> This shop buys items from players</label>
 <div class="ag-form-grid"><label class="ag-field">Pays (% of the item's price)<input type="number" min="1" max="100" step="1" data-shop-field="buysPercent" value="${E(d.buys.percent)}"></label></div>
 <div class="ag-field"><span id="agm-shop-buy-types">Item types it buys</span><div class="ag-chip-group" role="group" aria-labelledby="agm-shop-buy-types">${SHOP_BUY_TYPES.map(t=>`<button type="button" class="ag-chip" data-shop-buy-type="${E(t)}" aria-pressed="${types.has(t)}">${E(typeLabel(t))}</button>`).join('')}</div><p class="ag-field__hint">None picked: every type here. Containers are never bought. Players sell from the shop window while the shop is shown to them; an item the shop doesn't stock yet comes in as a hidden line for you to show or remove.</p></div></section>`;
}
/** 0.24.0: a line's category in the editor and the player view: its item type's label. */
const lineCategory=l=>typeLabel(l.item?.type??'item');
/** 0.26.0: the items table has five columns (item, price, stock, hidden, remove); flavour and cost sit on a second line under each item. */
function linesTable(d){
 const coins=coinChoices(electrumEnabled());
 if(!d.lines.length)return emptyState('No items yet','Use Add item… below, or drop items from a character sheet, the Items sidebar, a compendium or a folder.',{icon:'fa-box-open'});
 const row=l=>{const it=l.item??{},qty=Number(it.system?.quantity)||1,n=lineName(l),contents=(l.contents??[]).length,coinOpts=[...new Set([...coins,l._coin])].map(c=>opt(c,c,l._coin)).join('');
  // 0.24.0: the GM sees the line's own snapshot (what is sold), as dnd5e shows it; a click opens it read only.
  const tipped=inner=>itemButton({key:`gm:${l.lineId}`,data:it,name:n,inner,cls:'agm-item-link agm-shop-item__open'});
  return `<tr class="agm-line-main" data-line="${E(l.lineId)}"><td><div class="agm-shop-item">${it.img?tipped(`<img class="agm-shop-thumb" src="${E(it.img)}" alt="">`):''}<div class="agm-shop-item__text">${tipped(`<strong>${E(n)}</strong>`)}${qty>1?` <span class="ag-badge">Sold as ${E(qty)}</span>`:''}${contents?` <span class="ag-badge">With ${contents} ${contents===1?'item':'items'} inside</span>`:''}${lineRepeats(d.lines,l)?` <span class="ag-badge ag-badge--warn">Already in this shop</span>`:''}${l.soldIn&&l.hidden?` <span class="ag-badge ag-badge--warn">${icon('fa-hand-holding-dollar')} Bought from players</span>`:''}${l.itemId?'':`<span class="ag-badge ag-badge--warn">No permanent id</span>`}</div></div></td>
  <td class="agm-cell-price" data-label="Price each"><div class="agm-shop-price"><input type="number" min="0" step="any" data-line-field="_price" value="${E(l._price)}" aria-label="Price of ${E(n)}"><select data-line-field="_coin" aria-label="Price coin of ${E(n)}">${coinOpts}</select></div></td>
  <td class="agm-cell-stock" data-label="Stock"><input class="agm-shop-num" type="number" min="0" step="1" data-line-field="_stock" value="${E(l._stock)}" placeholder="∞" aria-label="Stock of ${E(n)} (blank: unlimited)">${l.stock===0&&!l._stockEdited?' <span class="ag-badge ag-badge--danger">Sold out</span>':''}</td>
  <td class="agm-cell-hidden" data-label="Hidden"><input type="checkbox" role="switch" data-line-field="hidden"${l.hidden?' checked':''} aria-label="Hide ${E(n)} from players"></td>
  <td class="is-actions agm-cell-remove">${button('shop-line-remove','',{kind:'icon sm danger',ic:'fa-trash',attrs:`data-line-id="${E(l.lineId)}" aria-label="Remove ${E(n)}" ${tip(`Remove ${n}`)}`})}</td></tr>
  <tr class="agm-line-extra" data-line="${E(l.lineId)}"><td colspan="5"><div class="agm-line-extra__grid"><label class="ag-field ag-field--inline">Flavour<input type="text" maxlength="${LINE_FLAVOUR_MAX}" data-line-field="flavour" value="${E(l.flavour??'')}" placeholder="Optional" aria-label="Flavour text for ${E(n)}"></label><label class="ag-field ag-field--inline">Cost <span class="ag-gm-flag">${icon('fa-eye-slash')} GM</span><input class="agm-shop-num" type="number" min="0" step="any" data-line-field="_cost" value="${E(l._cost)}" aria-label="Cost of ${E(n)} (GM only)"></label></div></td></tr>`;};
 const groups=groupByCategory(d.lines,lineCategory);
 const body=groups.map(g=>`<tbody class="agm-shop-lines__group"><tr class="agm-shop-lines__cat"><th scope="rowgroup" colspan="5">${E(g.category)} · ${g.lines.length}</th></tr>${g.lines.map(row).join('')}</tbody>`).join('');
 return `<div class="ag-table-wrap"><table class="ag-table agm-shop-lines"><thead><tr><th scope="col">Item</th><th scope="col">Price each</th><th scope="col">Stock</th><th scope="col">Hidden</th><th scope="col"><span class="ag-sr-only">Remove</span></th></tr></thead>${body}</table></div>`;
}
/** 0.24.0: is the Actor a merchant was taken from still there? (A reference only: a missing one changes nothing.) */
function actorGone(ref){
 if(!ref)return false;
 try{const f=globalThis.fromUuidSync;if(typeof f==='function'&&ref.uuid)return !f(ref.uuid);return ref.id?!game.actors?.get?.(ref.id):false;}catch{return false;}
}
/** 0.47.0: the world Actor for a merchant-token link, or null when it is gone. */
function linkActor(uuid){try{const f=globalThis.fromUuidSync;const a=typeof f==='function'&&uuid?f(uuid):null;return a?.documentName==='Actor'?a:null;}catch{return null;}}
/** 0.48.0: "Merchant actors (tokens)": the Actors whose tokens open this shop for players (only while it is shown to them). Shops and services. */
export function tokenLinkFieldHTML(d){
 const list=merchantActorUuidsOf(d);
 const chips=list.map(uuid=>{
  const a=linkActor(uuid),portrait=String(a?.img??''),name=a?E(a.name):'An Actor that no longer exists';
  const art=a&&portrait&&portrait!==(d.merchant?.img??'')?button('shop-link-art','Use portrait as art',{kind:'ghost sm',ic:'fa-image',attrs:`data-uuid="${E(uuid)}" ${tip('Copies this Actor\'s portrait into Merchant art. You can change it again.')}`}):'';
  return `<li class="ag-chip agm-merchant__chip">${icon(a?'fa-user-tag':'fa-user-slash')} <strong>${name}</strong>${art}<button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="shop-link-remove" data-uuid="${E(uuid)}" aria-label="Remove ${a?E(a.name):'this Actor'}" ${tip('Unlink this Actor. Its tokens stop opening this shop.')}>${icon('fa-xmark')}</button></li>`;
 }).join('');
 return `<div class="ag-field ag-field--wide agm-merchant" data-merchant-link-drop><span id="agm-link-label">Merchant actors (tokens)</span>${list.length?`<ul class="agm-merchant__linked ag-chip-group" role="list" aria-labelledby="agm-link-label">${chips}</ul>`:'<p class="agm-merchant__linked" role="status"><span class="agm-merchant__none">No Actors linked</span></p>'}
  <div class="agm-dropzone agm-merchant__drop">${button('shop-link-pick','Choose Actor…',{kind:'sm',ic:'fa-user-plus'})}${list.length?button('shop-link-clear','Unlink all',{kind:'sm',ic:'fa-eraser',attrs:tip('Unlink every Actor. Their tokens stop opening this shop.')}):''}<span>or drop an Actor here to add it. Players double-click any of these Actors\' tokens to open the shop, only while it is shown to them. You keep the Actor sheet; use the Token HUD to open the shop. One Actor can run one shop; one shop can have several Actors.</span></div></div>`;
}
/** Merchant name, art, the Actor drop and (when one was dropped) the reference note with Clear. Shops and services. */
function merchantFields(d){
 const ref=d.merchant?.actor??null,gone=actorGone(ref);
 const linked=ref?`<p class="agm-merchant__linked" role="status">${icon(gone?'fa-user-slash':'fa-user-tag')}<span>${gone?`From an Actor that no longer exists (${E(ref.name||ref.id||'unknown')}); the name and art stay as they are.`:`Name and art taken from the Actor <strong>${E(ref.name||ref.id)}</strong>. Edit either by hand; the Actor is only a note.`}</span>${button('shop-merchant-clear','Clear',{kind:'sm',ic:'fa-eraser',attrs:tip('Forget the Actor and empty the merchant name and art, for typing them by hand')})}</p>`:'';
 return `<label class="ag-field">Merchant name<input type="text" maxlength="${MERCHANT_NAME_MAX}" data-shop-field="merchantName" value="${E(d.merchant?.name??'')}"></label>
  <div class="ag-field"><span>Merchant art</span><div class="agm-shop-art">${art(d.merchant,'agm-shop-art__img')}<input type="text" data-shop-field="merchantImg" value="${E(d.merchant?.img??'')}" placeholder="Image path" aria-label="Merchant art path">${button('shop-pick-art','Choose image…',{kind:'sm',ic:'fa-image'})}</div><span class="ag-field__hint">Empty: the merchant's initials.</span></div>
  <div class="ag-field ag-field--wide agm-merchant" data-merchant-drop>${linked}<div class="agm-dropzone agm-merchant__drop">${button('shop-merchant-pick','Choose Actor…',{kind:'sm',ic:'fa-user-plus'})}<span>or drop an Actor (an NPC) here to use its name and portrait as the merchant. You can still change both by hand.</span></div></div>`+tokenLinkFieldHTML(d);
}
/**
 * 0.26.0: the Settlement select (Locations' settlements; a place already picked that isn't one stays, marked), for the
 * shop and service editors and the merchant-list editor. `attr` is the data attribute the editor listens on. Null
 * without Locations.
 */
/** The Settlement select's label for a saved place that is not in the settlement list: its name, or Missing when Locations no longer has it. Never the id. */
export const settlementOptionLabel=loc=>loc&&String(loc.name??'').trim()?`${String(loc.name).trim()} (not a settlement)`:'Missing: a place that no longer exists (choose another or None)';
export function settlementSelect(d,{attr='data-shop-field',hint}={}){
 if(!locationsApi())return null;
 const towns=settlements(),all=locationMap(),cur=d.locationId&&!towns.some(l=>l.id===d.locationId)?opt(d.locationId,settlementOptionLabel(all.get(d.locationId)),d.locationId):'';
 const words=SETTLEMENT_WORDS.map(w=>w[0].toUpperCase()+w.slice(1)).join(', ');
 return `<label class="ag-field">Settlement<select ${attr}="locationId"><option value="">None</option>${towns.map(l=>opt(l.id,l.name,d.locationId)).join('')}${cur}</select><span class="ag-field__hint">${towns.length?E(hint??'Settlements from Codex. Players see the name only once it is revealed in Codex.'):`No settlements in Codex yet. A location counts when its Type names one (${E(words)}).`}</span></label>`;
}
/** 0.24.0: Settlement: a select of Locations' settlements, or a typed name when Locations is not active. */
function settlementField(d){
 const typed=hint=>`<label class="ag-field">Settlement${loc?' (typed)':''}<input type="text" maxlength="${MERCHANT_NAME_MAX}" data-shop-field="settlement" value="${E(d.settlement??'')}" placeholder="Town or city name"><span class="ag-field__hint">${hint}</span></label>`;
 const loc=locationsApi();
 if(!loc)return typed('Ashen Gate | Codex is not active, so type the settlement. Players see this name.');
 return settlementSelect(d)+(d.settlement?typed('Typed while Codex was off. Used only when no settlement is picked above.'):'');
}
/** 0.26.0: actions in an editor that change the saved record at once (not the draft) carry this badge. */
const appliesNow=`<span class="ag-badge ag-badge--warn agm-now" ${tip('These buttons change the saved shop now; they do not wait for Save Changes')}>${icon('fa-bolt')} Applies now</span>`;
/** The editor's head: back to the list, the name, and (saved records) the immediate actions under "Applies now". */
function editorHead(d,saved,{kind}){
 const back=button('shop-back','All shops',{kind:'ghost sm',ic:'fa-arrow-left',attrs:'aria-label="Back to all shops and services"'});
 const now=saved?`<span class="agm-now-group">${appliesNow}${shownBadge(saved)}<span class="ag-btn-group">${saved.kind==='service'&&!saved.known?'':button('shop-duplicate','Duplicate',{kind:'sm',ic:'fa-copy',attrs:`data-shop="${E(saved.id)}" aria-label="Duplicate ${E(saved.name)}"`})}${presentButtons(saved)}</span></span>`:'';
 return `<div class="agm-shop-editor__head">${back}<h2>${E(d.saved?d.name||`Unnamed ${kind}`:`New ${kind}`)}</h2>${now}</div>`;
}
const ED_TABS=[{id:'details',label:'Details'},{id:'items',label:'Items'},{id:'coins',label:'Coins & buying'}];
function editorView(app){
 const d=app.shopDraft;
 if(!d)return '';
 if(d.kind==='service')return serviceEditorView(d);
 const saved=d.id?readAll().find(s=>s.id===d.id)??null:null;
 const restockable=d.lines.some(l=>l.stockStart!==null&&l.stockStart!==undefined);
 const tab=ED_TABS.some(t=>t.id===app.shopEdTab)?app.shopEdTab:'details';
 const details=`<div class="ag-form-grid">
  <label class="ag-field">Shop name<input type="text" maxlength="${MERCHANT_NAME_MAX}" data-shop-field="name" value="${E(d.name)}" required><span class="ag-field__hint">Required.</span></label>
  ${settlementField(d)}
  ${merchantFields(d)}
  <label class="ag-field ag-field--wide">Flavour text (players see this)<textarea maxlength="${SHOP_FLAVOUR_MAX}" data-shop-field="flavour" rows="3">${E(d.flavour??'')}</textarea></label>
  <label class="ag-field ag-field--wide"><span>GM notes <span class="ag-gm-flag">${icon('fa-eye-slash')} GM only</span></span><textarea data-shop-field="gmNotes" rows="2">${E(d.gmNotes??'')}</textarea></label>
 </div>
 ${d.saved?`<section class="ag-section agm-danger-zone"><div class="ag-section__head"><h3 class="ag-section__title">Danger zone</h3></div><p class="ag-field__hint">Deleting removes the shop and its items list. Its id is never reused.</p>${button('shop-delete','Delete shop…',{kind:'danger',ic:'fa-trash'})}</section>`:''}`;
 const items=`<section class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Items for sale · ${d.lines.length}</h3>${saved?`<span class="agm-now-group">${appliesNow}${button('shop-restock','Restock…',{kind:'sm',ic:'fa-boxes-stacked',disabled:!restockable,attrs:tip('Stock back to where it started')})}</span>`:''}</div>
 ${linesTable(d)}
 <div class="agm-dropzone agm-shop-drop" data-shop-drop>${button('shop-add-item','Add item…',{kind:'sm',ic:'fa-plus'})}<span>or drop items here from a character sheet, the Items sidebar, a compendium or a folder. A container brings what is inside it. The source item is not changed.</span></div>
 <p class="ag-field__hint">Price starts at the item's own price. Stock blank means unlimited; a number counts down with each sale. Hidden items and cost never reach players.</p></section>`;
 const body=tab==='items'?items:tab==='coins'?purseSection(d,saved)+buysSection(d):details;
 return `<div class="agm-shop-editor">${editorHead(d,saved,{kind:'shop'})}${subTabs({group:'agm-shop-ed',label:'Shop editor sections',tabs:ED_TABS.map(t=>({...t,count:t.id==='items'?d.lines.length:undefined})),selected:tab})}<div class="agm-subpanel" ${tabPanelAttrs('agm-shop-ed',tab)}>${body}</div></div>`;
}
/** 0.22.0: one bank exchange in its log: who, whose coins, from → to, the fee. */
const bankLogLine=h=>`${h.userName??'Unknown'} (${h.payFrom==='purse'?'Party purse':h.payerName??'Unknown'}): ${h.total} ${h.from} → ${h.receive} ${h.to}${h.fee?`, fee ${h.fee} ${h.from} (included)`:', no fee'}`;
/** 0.22.0: the bank's own log, newest first (GM only: it lives on the GM Data page and the API refuses players). */
function serviceLogSection(id){
 const log=serviceLogOf(id).filter(h=>h?.kind==='bank-exchange').reverse();
 const rows=log.map(h=>`<li class="ag-row"><span class="ag-row__icon" aria-hidden="true">${icon('fa-scale-balanced')}</span><div class="ag-row__main"><span class="ag-row__title">${E(bankLogLine(h))}</span><span class="ag-row__meta">${E(new Date(h.realTime).toLocaleString())}</span></div></li>`).join('');
 return `<section class="ag-section agm-service-log"><div class="ag-section__head"><h3 class="ag-section__title">Log · ${log.length} <span class="ag-gm-flag">${icon('fa-eye-slash')} GM only</span></h3></div>
 <p class="ag-field__hint">Every coin exchange at this bank, newest first (the last ${SHOP_LOG_CAP} are kept). Players never see this log.</p>
 ${log.length?`<ul class="ag-rows">${rows}</ul>`:`<div class="ag-empty">${icon('fa-scale-balanced')}<p class="ag-empty__title">No exchanges yet</p><p class="ag-empty__text">Each exchange made here is listed with who made it and when.</p></div>`}</section>`;
}
/** 0.20.0: the editor for a service: the shared fields, then the type select and that type's settings (no items, no purse). */
function serviceEditorView(d){
 const saved=d.id?servicesAll().find(s=>s.id===d.id)??null:null,known=Boolean(serviceType(d.service?.type));
 const fields=known?`<div class="ag-form-grid">
  <label class="ag-field">Service name<input type="text" maxlength="${MERCHANT_NAME_MAX}" data-shop-field="name" value="${E(d.name)}" required><span class="ag-field__hint">Required.</span></label>
  ${settlementField(d)}
  ${merchantFields(d)}
  <label class="ag-field ag-field--wide">Flavour text (players see this)<textarea maxlength="${SHOP_FLAVOUR_MAX}" data-shop-field="flavour" rows="3">${E(d.flavour??'')}</textarea></label>
  <label class="ag-field ag-field--wide"><span>GM notes <span class="ag-gm-flag">${icon('fa-eye-slash')} GM only</span></span><textarea data-shop-field="gmNotes" rows="2">${E(d.gmNotes??'')}</textarea></label>
 </div>`:'';
 return `<div class="agm-shop-editor">${editorHead(d,saved,{kind:'service'})}
 ${fields}${serviceSettingsHTML(d)}${saved&&known&&d.service?.type==='bank'?serviceLogSection(d.id):''}
 ${d.saved?`<section class="ag-section agm-danger-zone"><div class="ag-section__head"><h3 class="ag-section__title">Danger zone</h3></div><p class="ag-field__hint">Deleting removes the service. Its id is never reused. Merchant lists that name it skip it.</p>${button('shop-delete','Delete service…',{kind:'danger',ic:'fa-trash'})}</section>`:''}
 </div>`;
}
const SUBS=[{id:'list',label:'Shops & services'},{id:'lists',label:'Merchant lists'},{id:'maintenance',label:'Maintenance'}];
/** The GM's sub-tab: 'list' or 'lists' (the 0.25 'editor' sub-tab is the list with its editor open). */
const subOf=app=>app.shopSub==='lists'||app.shopSub==='maintenance'?app.shopSub:'list';
/** While an editor is open it replaces its list and the sub-tab row (one level of tabs: the editor's own). */
const editing=app=>subOf(app)==='lists'?Boolean(app.listDraft):Boolean(app.shopDraft);
export function shopsView(app){
 if(!isGM())return '';
 if(app.shopSub==='editor')app.shopSub='list';
 const sub=subOf(app);
 const body=sub==='lists'?listsView(app):sub==='maintenance'?maintenanceView(app):app.shopDraft?editorView(app):listView(app);
 if(editing(app))return `<section class="agm-shops" aria-label="Shops">${body}</section>`;
 return `<section class="agm-shops" aria-label="Shops">${subTabs({group:'agm-shops',label:'Shops sections',tabs:SUBS,selected:sub})}<div class="agm-subpanel" ${tabPanelAttrs('agm-shops',sub)}>${body}</div></section>`;
}
export function shopsFooter(app){
 if(!isGM())return null;
 const sub=subOf(app);
 if(sub==='lists')return listsFooter(app);
 if(sub==='maintenance')return maintenanceFooter(app);
 if(app.shopDraft){
  if(app.shopDraft.kind==='service'&&!serviceType(app.shopDraft.service?.type))return `<footer class="ag-footer agm-footer">${button('shop-cancel','Cancel',{kind:'ghost'})}<span class="ag-footer__status" role="status">${E(UNKNOWN_TYPE)}: can't be changed here</span>${button('shop-save','Save Changes',{kind:'primary',disabled:true})}</footer>`;
  return `<footer class="ag-footer agm-footer">${button('shop-cancel','Cancel',{kind:'ghost'})}<span class="ag-footer__status" role="status" data-shop-status>${E(app.shopStatus??'')}</span>${button('shop-save','Save Changes',{kind:'primary'})}</footer>`;
 }
 if(app.shopImport)return importFooter(app);
 return null;
}
/** 0.26.0: true while a shop/service or merchant-list draft has unsaved edits (the window asks before closing). */
export const shopsDirty=app=>Boolean((app?.shopDraft&&app.shopDirty)||(app?.listDraft&&app.listDirty));

/* ---------- Wiring ---------- */
const markDirty=(app,root)=>{app.shopDirty=true;app.shopStatus='Unsaved changes';const st=root.querySelector?.('[data-shop-status]');if(st)st.textContent=app.shopStatus;};
export const dragData=event=>readDrop(event);
const report=(added,skipped)=>{
 const repeats=added.filter(a=>a.repeat).map(a=>a.name);
 if(added.length)ui.notifications?.info(`Added ${added.length} ${added.length===1?'item':'items'}: ${added.map(a=>a.name).join(', ')}.`);
 if(repeats.length)ui.notifications?.warn(`Already in this shop: ${repeats.join(', ')}. Added again as a separate line.`);
 if(skipped.length)ui.notifications?.warn(`Not added: ${skipped.map(s=>`${s.name} (${s.reason})`).join(', ')}`);
 if(!added.length&&!skipped.length)ui.notifications?.warn('Nothing to add.');
};
/** Adds dropped items to the open draft (saved with Save Changes, discarded with Cancel). */
export async function dropIntoDraft(app,data){
 gmOnly();if(!app.shopDraft)return {added:[],skipped:[]};
 const {items,skipped}=await itemsFromDrop(data);
 const {lines,added}=linesFor(items,app.shopDraft.lines);
 app.shopDraft.lines=[...app.shopDraft.lines,...lines.slice(app.shopDraft.lines.length).map(lineDraft)];
 if(added.length)app.shopDirty=true,app.shopStatus='Unsaved changes';
 report(added,skipped);return {added,skipped};
}
/** 0.24.0: a dropped Actor becomes the open draft's merchant (name, portrait, reference note). GM only. */
export async function dropMerchant(app,data){
 gmOnly();if(!app.shopDraft)return null;
 const x=[].concat(data??[])[0];
 let actor=null;try{actor=x?.type==='Actor'&&x.uuid?await fromUuid(x.uuid):null;}catch{actor=null;}
 if(actor?.documentName!=='Actor'){ui.notifications?.warn('Drop an Actor (an NPC from the Actors sidebar or a compendium) to set the merchant.');return null;}
 app.shopDraft.merchant=merchantFromActor(app.shopDraft.merchant,actor);app.shopDirty=true;app.shopStatus='Unsaved changes';
 ui.notifications?.info(`Merchant: ${actor.name}. Save Changes to keep it.`);return app.shopDraft.merchant;
}
/** 0.47.0: sets the open draft's merchant-token Actor from a pick or drop. Refuses a non-world Actor and an Actor another shop already runs (plain message, nothing changes). GM only. */
export async function linkMerchantActor(app,data){
 gmOnly();const d=app.shopDraft;if(!d)return null;
 const x=[].concat(data??[])[0];
 let actor=null;try{actor=x?.type==='Actor'&&x.uuid?await fromUuid(x.uuid):null;}catch{actor=null;}
 if(actor?.documentName!=='Actor'){ui.notifications?.warn('Drop an Actor (an NPC from the Actors sidebar) to link the merchant token.');return null;}
 let uuid;try{uuid=merchantActorUuidOf(actor.uuid);}catch(e){ui.notifications?.warn(e.message);return null;}
 const owner=merchantLinkOwner([...readAll(),...readServices()],uuid,d.id);
 if(owner){ui.notifications?.warn(`${actor.name} already runs ${owner.name}. One Actor can be linked to one shop. Clear the other link first.`);return null;}
 const list=merchantActorUuidsOf(d);
 if(list.includes(uuid)){ui.notifications?.info(`${actor.name} is already linked to this shop.`);return uuid;}
 d.merchantActorUuids=[...list,uuid];delete d.merchantActorUuid;app.shopDirty=true;app.shopStatus='Unsaved changes';
 ui.notifications?.info(`Merchant token: ${actor.name}. Save Changes to keep it.`);return uuid;
}
const isActorDrop=data=>[].concat(data??[])[0]?.type==='Actor';
export function bindShops(app,root,{error,render}){
 if(app.tab!=='shops'||!isGM())return;
 bindLists(app,root,{error,render});
 bindImport(app,root,{error,render});
 bindMerchantLink(app,root);
 // 0.26.0: kit sub-tabs (Shops & services / Merchant lists) and the shop editor's tabs; the window binds their arrow keys.
 for(const b of root.querySelectorAll('[id^="agm-shops-tab-"]'))b.addEventListener('click',()=>{app.shopSub=b.dataset.tab;app.linkPlan=null;render();});
 // 0.32.0: a list row's chevron opens its facts in place (no redraw, focus stays); the open rows are kept while the window is open.
 for(const b of root.querySelectorAll('[data-shop-more]'))b.addEventListener('click',()=>{
  const row=b.closest('.agm-srow'),id=row?.dataset.shopRow,open=b.getAttribute('aria-expanded')!=='true';
  app.shopOpen??=new Set();if(id)open?app.shopOpen.add(id):app.shopOpen.delete(id);
  b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',b.getAttribute('aria-label').replace(/^(Show|Hide)/,open?'Hide':'Show'));b.setAttribute('data-tooltip',open?'Hide details':'Show details');
  const d=row?.querySelector('.agm-srow__detail');if(d)d.hidden=!open;row?.classList.toggle('is-open',open);
 });
 for(const b of root.querySelectorAll('[id^="agm-shop-ed-tab-"]'))b.addEventListener('click',()=>{app.shopEdTab=b.dataset.tab;render();});
 bindFileButtons(root,([file])=>openImportFile(app,file).then(()=>render()).catch(error));
 root.querySelector('#agm-shop-search')?.addEventListener('input',e=>{app.shopSearch=e.target.value;const at=e.target.selectionStart;Promise.resolve(render()).then(()=>{const q=app.element?.querySelector?.('#agm-shop-search');if(q){q.focus();q.setSelectionRange?.(at,at);}}).catch(error);});
 root.querySelector('#agm-shop-sort')?.addEventListener('change',e=>{app.shopSort=e.target.value;render();});
 const d=app.shopDraft;if(!d)return;
 for(const el of root.querySelectorAll('[data-shop-field]'))el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',()=>{
  const f=el.dataset.shopField,v=el.type==='checkbox'?el.checked:el.value;
  if(f==='merchantName')d.merchant={...d.merchant,name:v};else if(f==='merchantImg')d.merchant={...d.merchant,img:v};
  else if(f==='locationId')d.locationId=v||null;else if(f==='buysEnabled')d.buys.enabled=v;else if(f==='buysPercent')d.buys.percent=v;
  else if(f==='serviceType'){const t=serviceType(v);d.service={type:v,settings:t?t.defaults():{}};markDirty(app,root);render();return;}
  else if(f==='hasPurse'){d.purse=v?(d.purse??Object.fromEntries(coinChoices(electrumEnabled()).map(c=>[c,0]))):null;d.purseStart=v?(d.purseStart??{...d.purse}):null;markDirty(app,root);render();return;}
  else d[f]=v;
  markDirty(app,root);
 });
 for(const el of root.querySelectorAll('[data-svc-setting]'))el.addEventListener(el.tagName==='SELECT'||el.type==='checkbox'?'change':'input',()=>{d.service.settings={...d.service.settings,[el.dataset.svcSetting]:el.type==='checkbox'?el.checked:el.value};markDirty(app,root);});
 for(const b of root.querySelectorAll('[data-shop-buy-type]'))b.addEventListener('click',()=>{const t=b.dataset.shopBuyType,on=d.buys.types.includes(t);d.buys.types=on?d.buys.types.filter(x=>x!==t):[...d.buys.types,t];b.setAttribute('aria-pressed',String(!on));markDirty(app,root);});
 for(const el of root.querySelectorAll('[data-line-field]'))el.addEventListener(el.type==='checkbox'||el.tagName==='SELECT'?'change':'input',()=>{
  const line=d.lines.find(l=>l.lineId===el.closest?.('[data-line]')?.dataset.line);if(!line)return;
  const f=el.dataset.lineField;line[f]=el.type==='checkbox'?el.checked:el.value;if(f==='_stock')line._stockEdited=true;
  markDirty(app,root);
 });
 const zone=root.querySelector('[data-shop-drop]');
 if(zone){
  zone.addEventListener('dragover',ev=>{ev.preventDefault();zone.classList.add('agm-drop-over');});
  zone.addEventListener('dragleave',ev=>{if(!zone.contains(ev.relatedTarget))zone.classList.remove('agm-drop-over');});
  zone.addEventListener('drop',ev=>{ev.preventDefault();ev.stopPropagation();zone.classList.remove('agm-drop-over');const data=dragData(ev);
   if(isActorDrop(data)){dropMerchant(app,data).then(m=>{if(m)return render();}).catch(error);return;}
   dropIntoDraft(app,data).then(r=>{if(r.added.length)return render();}).catch(error);});
 }
 const link=root.querySelector('[data-merchant-link-drop]');
 if(link){
  link.addEventListener('dragover',ev=>{ev.preventDefault();link.classList.add('agm-drop-over');});
  link.addEventListener('dragleave',ev=>{if(!link.contains(ev.relatedTarget))link.classList.remove('agm-drop-over');});
  link.addEventListener('drop',ev=>{ev.preventDefault();ev.stopPropagation();link.classList.remove('agm-drop-over');linkMerchantActor(app,dragData(ev)).then(u=>{if(u)return render();}).catch(error);});
 }
 const who=root.querySelector('[data-merchant-drop]');
 if(who){
  who.addEventListener('dragover',ev=>{ev.preventDefault();who.classList.add('agm-drop-over');});
  who.addEventListener('dragleave',ev=>{if(!who.contains(ev.relatedTarget))who.classList.remove('agm-drop-over');});
  who.addEventListener('drop',ev=>{ev.preventDefault();ev.stopPropagation();who.classList.remove('agm-drop-over');dropMerchant(app,dragData(ev)).then(m=>{if(m)return render();}).catch(error);});
 }
}
/** Shop purse change from the editor: form, then a labelled confirmation with before → after. */
export async function purseDialog(id){
 const s=mustGet(id),ep=electrumEnabled();if(!s.purse)throw Error('This shop has no coin purse.');
 const form=await formDialog('Change the merchant\'s coins',[
  {name:'coin',label:'Coin',type:'select',value:'gp',options:coinChoices(ep).map(c=>({value:c,label:`${COIN_LABELS[c]} (${c}): ${s.purse[c]??0}`}))},
  {name:'op',label:'Change',type:'select',value:'add',options:[{value:'add',label:'Add'},{value:'remove',label:'Remove'},{value:'set',label:'Set to'}]},
  {name:'amount',label:'Amount',type:'number',value:''},
  {name:'reason',label:'Reason (optional)',type:'text',value:''},
  {name:'asStart',label:'Also make this the starting cash (what Restock cash goes back to)',type:'checkbox',value:'1'}
 ],{ok:'Review Change'});
 if(!form)return null;
 const op=['add','remove','set'].includes(form.op)?form.op:'add',coin=coinChoices(ep).includes(form.coin)?form.coin:'gp',asStart=[].concat(form.asStart??[]).length>0;
 const plan=planShopPurseAdjust({purse:s.purse,op,coin,amount:form.amount,electrum:ep});
 if(!await confirmDialog(`${s.name}: ${COIN_LABELS[coin]} ${plan.before[coin]??0} → ${plan.after[coin]} ${coin}.\nCoins after: ${coinsText(plan.after)}.${asStart?'\nThis also becomes the starting cash.':''}${form.reason?.trim()?`\nReason: ${form.reason.trim()}`:''}`,{title:'Change the merchant\'s coins?',yes:`Set ${coin} to ${plan.after[coin]}`}))return null;
 return adjustPurse(id,{op,coin,amount:form.amount,reason:form.reason??'',asStart});
}
function openArtPicker(app,render){
 const FP=foundry.applications?.apps?.FilePicker?.implementation??globalThis.FilePicker;
 if(!FP)throw Error('The Foundry file picker is not available here. Type the image path instead.');
 new FP({type:'image',current:app.shopDraft?.merchant?.img??'',callback:path=>{if(!app.shopDraft)return;app.shopDraft.merchant={...app.shopDraft.merchant,img:path};app.shopDirty=true;app.shopStatus='Unsaved changes';render();}}).render(true);
}
const discardOk=async app=>!app.shopDirty||confirmDanger('Your changes to this shop are not saved. Discard them?',{title:'Discard unsaved changes?',yes:'Discard changes',no:'Keep editing'});
const openDraft=(app,record,opts)=>{const same=app.shopDraft?.id&&app.shopDraft.id===record?.id;app.shopDraft=draftFrom(record,opts);app.shopDirty=false;app.shopStatus='';app.shopSub='list';if(!same)app.shopEdTab='details';};
/** Shops tab actions. Returns false when the action isn't a Shops one. */
export async function handleShops(app,action,b,{render,root}){
 if(await handleLists(app,action,b,{render,root}))return true;
 if(action.startsWith('shop-merchants-')){gmOnly();if(await handleMerchantLink(app,action,{render}))return true;}
 if(action.startsWith('shop-import')||action==='shop-export'){gmOnly();if(await handleImport(app,action,{render,root}))return true;}
 if(!action.startsWith('shop-'))return false;
 gmOnly();
 const d=app.shopDraft,svc=()=>servicesApi(),isSvc=id=>String(id??'').startsWith('SVC-');
 switch(action){
  case 'shop-new':if(!await discardOk(app))return true;openDraft(app,null);break;
  case 'shop-new-service':if(!await discardOk(app))return true;openDraft(app,null,{kind:'service'});break;
  case 'shop-clear-search':app.shopSearch='';break;
  case 'shop-edit':{if(d?.id!==b.dataset.shop&&!await discardOk(app))return true;const s=isSvc(b.dataset.shop)?svc().get(b.dataset.shop):get(b.dataset.shop);if(!s)throw Error(isSvc(b.dataset.shop)?'That service no longer exists.':'That shop no longer exists.');if(d?.id!==s.id)openDraft(app,s);else app.shopSub='list';break;}
  case 'shop-duplicate':{const copy=isSvc(b.dataset.shop)?await svc().duplicate(b.dataset.shop):await duplicate(b.dataset.shop);ui.notifications?.info(`Made ${copy.name}.`);break;}
  case 'shop-pick-art':openArtPicker(app,render);return true;
  // 0.27.0 (UT-31): keyboard alternatives to the editor's drop zones; the pick goes through the drop's own function.
  // 0.27.1: the window's handle puts focus back on the button afterwards (confirm or cancel).
  case 'shop-add-item':{
   if(!d||d.kind==='service')return true;
   try{const data=await pickShopItems({actors:game.actors??[],folders:game.folders??[],worldItems:game.items??[]});if(data)await dropIntoDraft(app,data);}
   finally{await render();}
   return true;
  }
  case 'shop-merchant-pick':{
   if(!d)return true;
   try{const data=await pickMerchantActor({actors:game.actors??[]});if(data)await dropMerchant(app,data);}
   finally{await render();}
   return true;
  }
  case 'shop-link-pick':{
   if(!d)return true;
   try{const data=await pickMerchantActor({actors:game.actors??[],title:'Choose the merchant token Actor',ok:'Link this Actor',hint:'Players double-click this Actor\'s token to open the shop, only while it is shown to them.'});if(data)await linkMerchantActor(app,data);}
   finally{await render();}
   return true;
  }
  case 'shop-link-remove':{if(!d)return true;d.merchantActorUuids=merchantActorUuidsOf(d).filter(u=>u!==b.dataset.uuid);delete d.merchantActorUuid;if(!d.merchantActorUuids.length)delete d.merchantActorUuids;app.shopDirty=true;app.shopStatus='Unsaved changes';break;}
  case 'shop-link-clear':{if(!d)return true;delete d.merchantActorUuid;delete d.merchantActorUuids;app.shopDirty=true;app.shopStatus='Unsaved changes';break;}
  case 'shop-link-art':{
   if(!d)return true;const a=linkActor(b.dataset.uuid);if(!a?.img||!merchantActorUuidsOf(d).includes(b.dataset.uuid))return true;
   d.merchant={...d.merchant,img:String(a.img)};app.shopDirty=true;app.shopStatus='Unsaved changes';break;
  }
  case 'shop-merchant-clear':{if(!d)return true;d.merchant={name:'',img:''};app.shopDirty=true;app.shopStatus='Unsaved changes';break;}
  case 'shop-line-remove':{
   const line=d?.lines.find(l=>l.lineId===b.dataset.lineId);if(!line)return true;
   if(!await confirmDanger(`Remove ${lineName(line)} from this shop? It leaves the shop when you save.`,{title:`Remove ${lineName(line)}?`,yes:'Remove item'}))return true;
   d.lines=d.lines.filter(l=>l!==line);app.shopDirty=true;app.shopStatus='Unsaved changes';break;
  }
  case 'shop-restock':{
   if(!d?.id)return true;
   if(!await confirmDialog('Put every item\'s stock back to where it started? Unlimited items stay unlimited. Unsaved stock edits are replaced.',{title:'Restock this shop?',yes:'Restock items'}))return true;
   const s=await restock(d.id);for(const l of d.lines){const fresh=s.lines.find(x=>x.lineId===l.lineId);if(fresh){l.stock=fresh.stock;l.stockStart=fresh.stockStart;l._stock=fresh.stock===null?'':String(fresh.stock);l._stockEdited=false;}}
   ui.notifications?.info('Stock is back to where it started.');break;
  }
  case 'shop-purse-adjust':{if(!d?.id)return true;const r=await purseDialog(d.id);if(!r)return true;d.purse=clone(r.shop.purse);d.purseStart=clone(r.shop.purseStart);ui.notifications?.info(`Merchant's coins: ${coinsText(r.shop.purse)}.`);break;}
  case 'shop-purse-restock':{
   if(!d?.id)return true;const s=mustGet(d.id);
   if(!await confirmDialog(`Put the merchant's coins back to the starting cash?\n${coinsText(s.purse)} → ${coinsText(s.purseStart)}.`,{title:'Restock cash?',yes:'Restock cash'}))return true;
   const r=await restockCash(d.id);d.purse=clone(r.purse);d.purseStart=clone(r.purseStart);ui.notifications?.info(`Merchant's coins: ${coinsText(r.purse)}.`);break;
  }
  case 'shop-back':case 'shop-cancel':{if(!await discardOk(app))return true;app.shopDraft=null;app.shopDirty=false;app.shopStatus='';app.shopSub='list';break;}
  case 'shop-save':{
   if(!d)return true;
   const rec=recordFrom(d);
   if(d.kind==='service'){const saved=d.id?await svc().save(rec):await svc().create(rec);openDraft(app,saved);app.shopStatus='Saved';ui.notifications?.info(`Saved ${saved.name}.`);break;}
   const old=d.id?readAll().find(s=>s.id===d.id):null;
   if(old?.purse&&!rec.purse&&Object.values(old.purse).some(n=>n>0)&&!await confirmDanger(`Remove ${old.name}'s coin purse? It holds ${coinsText(old.purse)}; those coins are not kept. The shop then has unlimited cash.`,{title:'Remove the merchant\'s coins?',yes:'Remove purse and save'}))return true;
   const saved=d.id?await save(rec):await create(rec);
   openDraft(app,saved);app.shopStatus='Saved';ui.notifications?.info(`Saved ${saved.name}.`);break;
  }
  case 'shop-delete':{
   if(!d?.id)return true;
   if(d.kind==='service'){
    if(!await confirmDanger(`Delete ${d.name}? The service is removed and this can't be undone. Coins already changed are not affected.`,{title:`Delete ${d.name}?`,yes:'Delete service'}))return true;
    await svc().delete(d.id,{confirm:true});ui.notifications?.info(`Deleted ${d.name}.`);app.shopDraft=null;app.shopDirty=false;app.shopStatus='';app.shopSub='list';break;
   }
   if(!await confirmDanger(`Delete ${d.name}? Its items list, prices and coins are removed and this can't be undone. Items already bought are not affected.`,{title:`Delete ${d.name}?`,yes:'Delete shop'}))return true;
   await remove(d.id,{confirm:true});ui.notifications?.info(`Deleted ${d.name}.`);app.shopDraft=null;app.shopDirty=false;app.shopStatus='';app.shopSub='list';break;
  }
  default:return false;
 }
 await render();return true;
}
/**
 * 0.19.0: an open editor follows sales and purchases on its shop, so Save Changes never drops an item a player just
 * sold or puts back stock that was bought: new lines come in, untouched stock and the merchant's coins follow the record.
 * Lines the GM removed in the draft stay removed.
 */
export function followRecord(d,stored){
 if(!d?.id||d.kind==='service'||!stored||stored.id!==d.id)return false;
 const known=new Set([...(d.knownLineIds??[]),...d.lines.map(l=>l.lineId)]),fresh=(stored.lines??[]).filter(l=>!known.has(l.lineId));let changed=false;
 if(fresh.length){d.lines=[...d.lines,...fresh.map(lineDraft)];d.knownLineIds=[...known,...fresh.map(l=>l.lineId)];changed=true;}
 for(const l of d.lines){const s=(stored.lines??[]).find(x=>x.lineId===l.lineId);if(s&&!l._stockEdited&&l.stock!==s.stock){l.stock=s.stock;l._stock=s.stock===null||s.stock===undefined?'':String(s.stock);changed=true;}}
 if(d.purse&&stored.purse&&JSON.stringify(d.purse)!==JSON.stringify(stored.purse)){d.purse=clone(stored.purse);changed=true;}
 return changed;
}
/** The GM's window follows saved shops, electrum and Locations changes. */
export function shopHooks(rerender,app=()=>null,on=(ev,fn)=>Hooks.on(ev,fn)){
 // 0.46.0: `on` registers each hook; the Features registry passes a tracked one so it can remove them.
 const onPage=(page,...rest)=>{if(rest.some(x=>x&&typeof x==='object'&&x.agBulk===true))return;if(page?.parent?.flags?.[ID]?.store!==STORE)return;const d=app()?.shopDraft,stored=page.flags?.[ID]?.shop;if(d&&stored)followRecord(d,stored);rerender();};
 for(const ev of ['createJournalEntryPage','updateJournalEntryPage','deleteJournalEntryPage'])on(ev,onPage);
 on(`${ID}.electrumChanged`,()=>rerender());
 on('ashenGate.bulkFinished',()=>rerender());
}
