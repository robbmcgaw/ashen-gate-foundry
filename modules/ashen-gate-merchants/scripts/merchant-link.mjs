/* ---- 0.48.0: "Link merchant actors…". One GM action (Shops → Maintenance) that gives each shop or service the world Actors that front it
   (a shop can have several), from structured data only: (a) the Actor reference the shop editor keeps (merchant.actor.uuid) when it is a
   world Actor that still exists, (b) every NPC id in the shop's merchantNpcIds (the pack record's `related` NPC refs) matched to the Actor's
   General Manager source id (flags['ashen-gate-manager'].source.sourceId, read as a plain property). Nothing is guessed from a name. Preview
   first, the GM unticks rows, Apply adds the ticked ones; it only ever adds, so an existing link stays; one Actor, one shop. The rules are
   core's planMerchantLinks (pure); this file reads the world, writes through the queue and draws the preview. ---- */
import {escapeHTML as E,planMerchantLinks,merchantActorUuidsOf,MERCHANT_ACTOR_UUID_RE} from './core.mjs';
import {readAll,queueShops} from './shops.mjs';
import {servicesAll} from './services.mjs';
import {writeRecord,syncPlayerView} from './shop-buy.mjs';
import {button,icon,tip,emptyState,rowsHTML} from './ui-parts.mjs';
import {hasLegacyData,previewLegacyImport,runLegacyImport} from './legacy-import.mjs';
import {confirmDialog} from './ag-dialogs.mjs';

const MANAGER='ashen-gate-manager';
const isGM=()=>Boolean(globalThis.game?.user?.isGM);
const gmOnly=()=>{if(!isGM())throw Error('GM only.');};
const clone=v=>structuredClone(v);
/** The Manager source id stamped on a world Actor, or null. A plain read of the stored flag: the Manager module need not be active. */
export const sourceIdOf=actor=>{const id=actor?.flags?.[MANAGER]?.source?.sourceId;return typeof id==='string'&&id?id:null;};
const worldActors=()=>[...(globalThis.game?.actors??[])];
const brief=a=>({uuid:a.uuid??(a.id?`Actor.${a.id}`:''),name:a.name??''});
/** Shops and the services this version knows, the records a token can open. */
const linkable=()=>[...readAll(),...servicesAll().filter(s=>s.known)];
function lookups(){
 const actors=worldActors(),bySource=new Map(),byUuid=new Map();
 for(const a of actors){
  const b=brief(a);if(!MERCHANT_ACTOR_UUID_RE.test(b.uuid))continue;// a world Actor only ('Actor.<id>')
  byUuid.set(b.uuid,b);
  const sid=sourceIdOf(a);if(sid)bySource.set(sid,[...(bySource.get(sid)??[]),b]);
 }
 return {actorByUuid:uuid=>byUuid.get(uuid)??null,actorsByNpcId:id=>bySource.get(id)??[]};
}
const buildPlan=()=>planMerchantLinks(linkable(),lookups());
const summary=plan=>({ready:plan.rows.filter(r=>r.status==='ready').length,actors:plan.rows.filter(r=>r.status==='ready').reduce((n,r)=>n+r.actors.length,0),skipped:plan.rows.filter(r=>r.status==='skipped').length,unmatched:plan.rows.filter(r=>r.status==='unmatched').length,linked:plan.linked});

/**
 * api.shops.merchantTokens.autoLink({apply, ids}). GM only. Without `apply` it only previews: {rows, linked, summary}, nothing is written.
 * With `apply: true` it links the 'ready' rows named in `ids` (all ready rows when `ids` is left out), planned again at that moment so a stale
 * preview cannot link anything that changed. A shop that already has a link is never overwritten, an Actor that already runs a shop is never
 * linked to a second one, and re-running links nothing new. Linking only adds Actors. Returns {linked: [{id, name, actors: [{uuid, name}]}], skipped: [{id, name, reason}]}.
 */
export async function autoLink({apply=false,ids}={}){
 gmOnly();
 if(apply!==true){const plan=buildPlan();return {...clone(plan),summary:summary(plan)};}
 const want=ids===undefined?null:new Set([].concat(ids).filter(x=>typeof x==='string'));
 const linked=[],skipped=[];
 await queueShops(async()=>{
  const plan=buildPlan(),records=new Map(linkable().map(r=>[r.id,r]));
  for(const row of plan.rows){
   if(want&&!want.has(row.id))continue;
   if(row.status!=='ready'){skipped.push({id:row.id,name:row.name,reason:row.reason});continue;}
   try{
    const old=records.get(row.id);
    if(!old)throw Error('That shop no longer exists.');
    const list=[...merchantActorUuidsOf(old),...row.actors.map(a=>a.uuid)];
    await writeRecord(old,{merchantActorUuids:list,updatedAt:Date.now(),updatedBy:globalThis.game?.user?.id??null});
    linked.push({id:row.id,name:row.name,actors:row.actors.map(a=>({uuid:a.uuid,name:a.name}))});
   }catch(e){skipped.push({id:row.id,name:row.name,reason:e?.message??String(e)});}
  }
  for(const id of want??[])if(!plan.rows.some(r=>r.id===id)&&!skipped.some(s=>s.id===id))skipped.push({id,name:records.get(id)?.name??'',reason:records.has(id)?'Nothing to add; left as it is.':'That shop no longer exists.'});
 });
 // The players' index page of linked Actors is rebuilt by the same code a shop save uses.
 if(linked.length)await syncPlayerView().catch(e=>console.warn(`ashen-gate-merchants | Could not update the shop player view: ${e?.message??e}`));
 return {linked:clone(linked),skipped:clone(skipped)};
}
export const merchantLinkApi=()=>({autoLink});

/* ---------- Shops → Maintenance ---------- */
const SOURCE={editor:'saved in the shop editor','npc-id':'NPC id'};
const STATUS={ready:['ag-badge--ok','fa-link','Ready to link'],skipped:['ag-badge--danger','fa-ban','Skipped'],unmatched:['','fa-circle-question','Not matched']};
const kindWord=r=>r.kind==='service'?'Service':'Shop';
function planRow(r,ticked){
 const [tone,ic,label]=STATUS[r.status],box=r.status==='ready'
  ?`<input type="checkbox" class="agm-merchant-pick" data-merchant-pick="${E(r.id)}"${ticked.has(r.id)?' checked':''} aria-label="Link ${E(r.name)} to ${E(r.actors.map(a=>a.name).join(', '))}">`:'';
 const meta=[kindWord(r),r.merchantName&&`Merchant: ${r.merchantName}`].filter(Boolean).map(E).join(' · ');
 const actors=r.actors.map(a=>`<span class="ag-row__meta">Actor: ${E(a.name)} (${E(SOURCE[a.source])})</span>`).join('');
 const why=[r.reason,...(r.reason?[]:r.notes)].filter(Boolean).map(t=>`<span class="ag-row__meta">${E(t)}</span>`).join('');
 return `<li class="ag-row agm-merchant-row" data-merchant-row="${E(r.id)}">${box}<div class="ag-row__main"><span class="ag-row__title">${E(r.name||'Unnamed')}</span><span class="ag-row__meta">${meta}</span>${actors}${why}</div><div class="ag-row__end"><span class="${['ag-badge',tone].filter(Boolean).join(' ')}">${icon(ic)} ${label}</span></div></li>`;
}
/** The Maintenance sub-tab: the action, or its preview in place of it. */
/** The Utilities data section: the Copy from Utilities… action while Utilities still holds shop records to copy; otherwise a one-line note saying why it is absent. */
function legacySection(){
 if(!hasLegacyData())return `<section class="ag-section agm-maintenance" aria-label="Utilities data"><div class="ag-section__head"><h3 class="ag-section__title">Utilities data</h3></div><p class="ag-field__hint">Nothing to copy: Utilities holds no shop data in this world. <strong>Copy from Utilities…</strong> shows here only while it does.</p></section>`;
 return `<section class="ag-section agm-maintenance" aria-label="Utilities data"><div class="ag-section__head"><h3 class="ag-section__title">Utilities data</h3></div><p class="ag-field__hint">Shops used to be part of Utilities. This copies its shops, services, merchant lists and shop logs here again, adding only what is missing. Nothing already here is overwritten and Utilities' data is not changed.</p>${button('shop-merchants-legacy','Copy from Utilities…',{kind:'sm',ic:'fa-clone'})}</section>`;
}
export function maintenanceView(app){
 const p=app.linkPlan;
 if(!p)return legacySection()+`<section class="ag-section agm-maintenance" aria-label="Merchant tokens"><div class="ag-section__head"><h3 class="ag-section__title">Merchant tokens</h3></div>
  <p class="ag-field__hint">Links each shop or service to the Actors that front it (one shop can have several), using the NPC ids in the shop's record and the Actor saved in its editor. You see a preview first and choose which rows to link. It only adds Actors: links you already made stay, and one Actor runs one shop.</p>
  ${button('shop-merchants-open','Link merchant actors…',{kind:'sm',ic:'fa-user-tag',attrs:tip('Preview which Actors would be linked to which shops')})}</section>`;
 const by=s=>p.rows.filter(r=>r.status===s),part=(title,list)=>list.length?`<section class="agm-shop-group"><h3 class="ag-eyebrow">${E(title)} · ${list.length}</h3>${rowsHTML(list.map(r=>planRow(r,p.ticked)),{cls:'agm-srows'})}</section>`:'';
 const none=!p.rows.length?emptyState('Nothing to link',p.linked?`All ${p.linked} ${p.linked===1?'shop is':'shops are'} already linked.`:'There are no shops or services yet.',{icon:'fa-user-tag'}):'';
 const intro=p.rows.length?`<p class="ag-field__hint">Untick any row you do not want. Only ticked rows are linked${p.linked?`; ${p.linked} already linked ${p.linked===1?'shop is':'shops are'} left as ${p.linked===1?'it is':'they are'}`:''}.</p>`:'';
 return `<section class="ag-section agm-maintenance" aria-label="Link merchant actors"><div class="ag-section__head"><h3 class="ag-section__title">Link merchant actors</h3></div>${intro}${none}${part('Ready to link',by('ready'))}${part('Skipped',by('skipped'))}${part('Not matched',by('unmatched'))}</section>`;
}
export function maintenanceFooter(app){
 const p=app.linkPlan;if(!p)return null;
 const n=p.ticked.size;
 return `<footer class="ag-footer agm-footer">${button('shop-merchants-cancel','Cancel',{kind:'ghost'})}<span class="ag-footer__status" role="status">${E(p.busy?'Working…':'')}</span>${button('shop-merchants-apply',`Link ${n}`,{kind:'primary',ic:'fa-link',disabled:!n||p.busy})}</footer>`;
}
const plural=(n,one,many)=>`${n} ${n===1?one:many}`;
/** Maintenance actions. Returns false when the action is not one of these. */
export async function handleMerchantLink(app,action,{render}){
 if(!action.startsWith('shop-merchants-'))return false;
 gmOnly();
 switch(action){
  case 'shop-merchants-open':{const plan=await autoLink();app.linkPlan={...plan,ticked:new Set(plan.rows.filter(r=>r.status==='ready').map(r=>r.id)),busy:false};await render();return true;}
  case 'shop-merchants-legacy':{
   const pv=previewLegacyImport();
   if(pv.nothing){ui.notifications?.info('Everything from Utilities is already here.');return true;}
   if(!await confirmDialog(`Copy from Utilities: ${pv.summary}. Utilities' data is not changed and nothing here is overwritten.`,{title:'Copy from Utilities?',yes:'Copy'}))return true;
   const done=await runLegacyImport();
   await syncPlayerView().catch(e=>console.warn(`ashen-gate-merchants | Could not update the shop player view: ${e?.message??e}`));
   ui.notifications?.info(`Copied ${done.summary}.`);await render();return true;
  }
  case 'shop-merchants-cancel':app.linkPlan=null;await render();return true;
  case 'shop-merchants-apply':{
   const p=app.linkPlan;if(!p||p.busy||!p.ticked.size)return true;
   p.busy=true;await render();
   try{
    const r=await autoLink({apply:true,ids:[...p.ticked]});
    ui.notifications?.info(r.linked.length?`Linked ${plural(r.linked.length,'shop','shops')} to ${r.linked.length===1?'its Actors':'their Actors'}.${r.skipped.length?` ${r.skipped.length} skipped.`:''}`:'Nothing was linked.');
    if(r.skipped.length)ui.notifications?.warn(`Skipped: ${r.skipped.map(s=>`${s.name||s.id} (${s.reason})`).join('; ')}`);
    app.linkPlan=null;
   }finally{if(app.linkPlan)app.linkPlan.busy=false;}
   await render();return true;
  }
  default:return false;
 }
}
/** Ticking a row only changes the Link button in place (no redraw, scroll and focus stay). */
export function bindMerchantLink(app,root){
 for(const box of root.querySelectorAll?.('[data-merchant-pick]')??[])box.addEventListener('change',()=>{
  const p=app.linkPlan;if(!p)return;
  box.checked?p.ticked.add(box.dataset.merchantPick):p.ticked.delete(box.dataset.merchantPick);
  const b=(app.element??root).querySelector?.('[data-action="shop-merchants-apply"]');
  if(b){b.disabled=!p.ticked.size||p.busy;b.lastChild.textContent=` Link ${p.ticked.size}`;}
 });
}
