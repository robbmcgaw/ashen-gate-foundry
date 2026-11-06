// Facilities tab (GM-only): rows, chips, filter, sort, group, and markup. No Foundry globals.
import {subTabs,tabPanelAttrs,fold} from './ag-html.mjs';
import {idDetails,plainToken} from './id-details.mjs';
import {costText} from './logic.mjs';
export const CHIPS=Object.freeze(['Locked','Unlocked','Acquired']);
export const SORTS=Object.freeze([['name','Name A-Z'],['status','Status'],['id','ID'],['owned','Copies owned']]);
export const GROUPS=Object.freeze([['status','Status'],['category','Category'],['definition','Definition status'],['none','No grouping']]);
export const PLACEMENTS=Object.freeze([['all','Any placement'],['shared','Shared'],['personal','Personal']]);
export const DEFAULT_VIEW=Object.freeze({search:'',status:'all',placement:'all',category:'all',sort:'name',group:'status'});
export const DEF_STATUS=Object.freeze({draft:'Draft',approved:'Approved',proposed:'Proposed'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Acquired wins over Unlocked; both need the Guildhall to be active. */
export function facilityChip({unlocked,owned}){return owned>0?'Acquired':unlocked?'Unlocked':'Locked';}
export function facilityRow(def,{unlocked=false,owned=0,installed=0,active=true,manual=unlocked,rankNow=0}={}){
 return {id:def.id,name:def.name||'Unnamed facility',definitionStatus:def.status||'draft',version:def.version||'',scope:def.scope||'',
  category:String(def.category??'').trim(),placements:[...(def.placements??[])],stages:(def.stages??[]).length,owned,installed,active,
  chip:facilityChip({unlocked,owned}),unlocked,manual,rankNow,
  description:typeof def.description==='string'?def.description.trim():'',gmNotes:typeof def.gm_notes==='string'?def.gm_notes.trim():'',
  costs:(def.stages??[]).map((t,i)=>({label:t.label||plainToken(t.key??''),text:costText(t,i)})).filter(c=>c.text)};
}
/** A decoration object's row (0.21.0): the same chip, copies and actions as a facility, with a picture instead of stages and costs. */
export function decorationRow(def,{unlocked=false,owned=0,placed=0,active=true,manual=unlocked,rankNow=0}={}){
 return {id:def.id,name:def.name||'Unnamed decoration',kind:'decoration',definitionStatus:def.status||'draft',version:def.version||'',scope:def.scope||'',
  category:'Decoration',placements:[],stages:0,owned,installed:placed,placed,active,chip:facilityChip({unlocked,owned}),unlocked,manual,rankNow,
  art:typeof def.art==='string'?def.art:'',width:def.width??1,height:def.height??1,
  description:typeof def.description==='string'?def.description.trim():'',gmNotes:typeof def.gm_notes==='string'?def.gm_notes.trim():'',costs:[]};
}
export function filterRows(rows,v={}){
 const f={...DEFAULT_VIEW,...v},q=String(f.search).trim().toLowerCase();
 return rows.filter(r=>(f.status==='all'||r.chip===f.status)&&(f.placement==='all'||r.placements.includes(f.placement))&&(f.category==='all'||r.category===f.category)
  &&(!q||[r.name,r.id,r.category,r.chip,r.definitionStatus,r.scope,r.description,...r.placements].some(t=>String(t).toLowerCase().includes(q))));
}
const byName=(a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
export function sortRows(rows,sort='name'){
 const cmp={name:byName,id:(a,b)=>a.id.localeCompare(b.id),status:(a,b)=>CHIPS.indexOf(a.chip)-CHIPS.indexOf(b.chip)||byName(a,b),owned:(a,b)=>b.owned-a.owned||byName(a,b)}[sort]||byName;
 return [...rows].sort(cmp);
}
/** [{key,label,rows}]; empty groups are dropped. */
const CATEGORY_ORDER=Object.freeze(['Profession','Decoration']);
/** Categories in display order (Profession, Decoration, then the rest A-Z); facilities without one are "Uncategorized". */
export function categoryOrder(rows){
 const set=[...new Set(rows.map(r=>r.category).filter(Boolean))];
 return set.sort((a,b)=>{const ia=CATEGORY_ORDER.indexOf(a),ib=CATEGORY_ORDER.indexOf(b);return (ia<0?9:ia)-(ib<0?9:ib)||a.localeCompare(b);});
}
export function groupRows(rows,group='status'){
 if(group==='category'){const keys=[...categoryOrder(rows),...(rows.some(r=>!r.category)?['']:[])];return keys.map(k=>({key:k||'none',label:k||'Uncategorized',rows:rows.filter(r=>r.category===k)})).filter(g=>g.rows.length);}
 if(group==='none')return rows.length?[{key:'all',label:'All facilities',rows}]:[];
 const keyOf=r=>group==='definition'?r.definitionStatus:r.chip;
 const keys=group==='definition'?[...new Set(rows.map(keyOf))].sort():CHIPS;
 return keys.map(k=>({key:k,label:group==='definition'?(DEF_STATUS[k]??plainToken(k)):k,rows:rows.filter(r=>keyOf(r)===k)})).filter(g=>g.rows.length);
}
export function listFacilitiesTab(rows,view={}){
 const f={...DEFAULT_VIEW,...view},shown=sortRows(filterRows(rows,f),f.sort);
 return {total:rows.length,shown:shown.length,categories:categoryOrder(rows),groups:groupRows(shown,f.group)};
}
// Actions that author or manage facility content. GM Setup must never offer these.
// 0.13.0: Guild Rank lives on the Facilities tab (its own row, labelled confirmation), not in GM Setup.
export const CONTENT_ACTIONS=Object.freeze(['unlock-facility','lock-facility','acquire','remove-copy','set-rank']);
export const CONTENT_FORMS=Object.freeze([]);
// 0.13.0: Create missing player rooms is a GM toolbar action on Personal Quarters.
export const QUARTERS_ACTIONS=Object.freeze(['add-rooms']);
export const SETUP_ACTIONS=Object.freeze(['browse-background']);
export const SETUP_FORMS=Object.freeze(['setup']);
// Seeders and QA tools: only in the GM-only Developer Tools at the end of GM Setup.
export const DEV_ACTIONS=Object.freeze(['load-demo']);
// Facilities tab sub-tabs (one level, kit 2.2 subTabs).
export const SUB_TABS=Object.freeze([['facilities','Facilities'],['decorations','Decorations']]);
export const SUB_GROUP='aghq-facilities';
/** "1 stage", "2 stages". */
export const plural=(n,one,many=`${one}s`)=>`${n} ${n===1?one:many}`;
const opts=(items,v)=>items.map(([value,label])=>`<option value="${esc(value)}" ${value===v?'selected':''}>${esc(label)}</option>`).join('');
const BADGE={Acquired:'ag-badge ag-badge--ok',Unlocked:'ag-badge ag-badge--accent',Locked:'ag-badge'};
const PLACE={shared:'Shared',personal:'Personal'};
/** 0.20.0: take-back controls on an unlocked facility. Remove copy… when a copy is owned; otherwise Lock again…, or a note when the guild rank unlocks it. */
function takeBack(r){
 if(r.owned>0)return `<button class="ag-btn ag-btn--sm ag-btn--danger" data-action="remove-copy" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-trash" aria-hidden="true"></i> Remove copy…</button><span class="aghq-hint">Remove every copy to lock it again.</span>`;
 if(r.rankNow)return `<span class="aghq-hint">Unlocked by Guild Rank ${r.rankNow}.</span>`;
 return `<button class="ag-btn ag-btn--sm ag-btn--danger" data-action="lock-facility" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-lock" aria-hidden="true"></i> Lock again…</button>`;
}
export function facilityCard(r){
 const act=!r.active?'<span class="aghq-hint">Activate the Guildhall first</span>'
  :!r.unlocked?`<button class="ag-btn ag-btn--sm" data-action="unlock-facility" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-lock-open" aria-hidden="true"></i> Unlock</button>`
  :`<button class="ag-btn ag-btn--sm" data-action="acquire" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-plus" aria-hidden="true"></i> Acquire +1</button>${takeBack(r)}`;
 return `<li class="ag-row aghq-catalogrow"><span class="ag-row__icon"><i class="fa-solid fa-warehouse" aria-hidden="true"></i></span><div class="ag-row__main"><span class="ag-row__title">${esc(r.name)}</span><span class="ag-row__meta">v${esc(r.version)} · ${esc(DEF_STATUS[r.definitionStatus]??plainToken(r.definitionStatus))} · ${esc(r.placements.map(p=>PLACE[p]??plainToken(p)).join(' / '))} · ${plural(r.stages,'stage')}</span>
${r.description?`<span class="aghq-row-text aghq-facdesc">${esc(r.description)}</span>`:''}${r.costs.length?`<ul class="aghq-costs" aria-label="Suggested costs (informational)">${r.costs.map(c=>`<li><span class="aghq-costs__stage">${esc(c.label)}:</span> ${esc(c.text)}</li>`).join('')}</ul>`:''}${r.gmNotes?fold({key:`facility-notes-${r.id}`,title:'GM notes',hint:'GM only',body:`<p class="aghq-row-text aghq-gmnotes">${esc(r.gmNotes)}</p>`}):''}${idDetails(r.id)}<span class="aghq-badges">${r.category?`<span class="ag-badge aghq-category" data-category="${esc(r.category)}">${esc(r.category)}</span>`:''}<span class="${BADGE[r.chip]??'ag-badge'}">${esc(r.chip)}</span><span class="ag-badge">Owned ${r.owned}</span><span class="ag-badge">Installed ${r.installed}</span></span></div><div class="ag-row__end">${act}</div></li>`;
}
/** One decoration object. Same Unlock / Acquire +1 / Remove copy… / Lock again… actions as a facility (they act on the id, whichever it is). */
export function decorationCard(r){
 const act=!r.active?'<span class="aghq-hint">Activate the Guildhall first</span>'
  :!r.unlocked?`<button class="ag-btn ag-btn--sm" data-action="unlock-facility" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-lock-open" aria-hidden="true"></i> Unlock</button>`
  :`<button class="ag-btn ag-btn--sm" data-action="acquire" data-id="${esc(r.id)}" type="button"><i class="fa-solid fa-plus" aria-hidden="true"></i> Acquire +1</button>${takeBack(r)}`;
 const picture=r.art?`<img class="aghq-decor-thumb" src="${esc(r.art)}" alt="" draggable="false">`:'<i class="fa-solid fa-image" aria-hidden="true"></i>';
 return `<li class="ag-row aghq-catalogrow" data-decoration-row="${esc(r.id)}"><span class="ag-row__icon">${picture}</span><div class="ag-row__main"><span class="ag-row__title">${esc(r.name)}</span><span class="ag-row__meta">v${esc(r.version)} · ${esc(DEF_STATUS[r.definitionStatus]??plainToken(r.definitionStatus))} · ${r.width}×${r.height} squares</span>
${r.description?`<span class="aghq-row-text aghq-facdesc">${esc(r.description)}</span>`:''}${r.gmNotes?fold({key:`facility-notes-${r.id}`,title:'GM notes',hint:'GM only',body:`<p class="aghq-row-text aghq-gmnotes">${esc(r.gmNotes)}</p>`}):''}${idDetails(r.id)}<span class="aghq-badges"><span class="${BADGE[r.chip]??'ag-badge'}">${esc(r.chip)}</span><span class="ag-badge">Owned ${r.owned}</span><span class="ag-badge">Placed ${r.placed}</span></span></div><div class="ag-row__end">${act}</div></li>`;
}
/** Guild row above the sub-tabs: rank, capacity and the GM's Set rank (asks first). Only once the Guildhall is active. */
export function guildBar(g){
 if(!g)return '';
 return `<div class="aghq-guildbar"><span class="aghq-guildbar__facts"><strong>Guild rank ${g.rank}</strong> · ${g.used}/${g.slots} shared facilities · ${plural(g.orders,'order')} per downtime</span><span class="aghq-guildbar__set"><label class="ag-field ag-field--inline">New rank <select data-rank>${[1,2,3,4,5].map(i=>`<option value="${i}" ${i===g.rank?'selected':''}>${i}</option>`).join('')}</select></label><button type="button" class="ag-btn ag-btn--sm" data-action="set-rank">Set rank…</button></span></div>`;
}
const field=(label,html)=>`<label class="ag-field ag-field--inline">${label} ${html}</label>`;
/**
 * The Facilities tab. opts: {active, sub ('facilities'|'decorations'), guild (guildBar facts), decor (decorationRow rows),
 * importHtml (the kit fileButton for the advanced importer), updateHtml (the file button for Update definitions from a file…),
 * updatePreview (the preview card markup, from updatePreviewHtml, shown above the list), manager (General Manager can open)}.
 */
export function facilitiesPanel(view,list,{active=true,sub='facilities',guild=null,decor=[],importHtml='',updateHtml='',updatePreview='',manager=false}={}){
 const v={...DEFAULT_VIEW,...view};
 const pick=SUB_TABS.some(([id])=>id===sub)?sub:'facilities';
 const tabs=subTabs({group:SUB_GROUP,label:'Facilities sections',tabs:SUB_TABS.map(([id,label])=>({id,label,count:id==='facilities'?list.total:decor.length})),selected:pick});
 const panel=id=>tabPanelAttrs(SUB_GROUP,id);
 if(pick==='decorations'){
  const groups=groupRows(sortRows(decor,'name'),'status').map(g=>`<section class="aghq-facgroup"><h4 class="ag-eyebrow">${esc(g.label)} (${g.rows.length})</h4><ul class="ag-rows">${g.rows.map(decorationCard).join('')}</ul></section>`).join('');
  const body=decor.length?`<p class="aghq-hint">Decorations are cosmetic: players place them in their rooms and in the Guildhall for fun, and they have no function. Unlock one, then Acquire +1 to give the guild a copy to place. Remove copy… and Lock again… take them back.${active?'':' Nothing can be unlocked or acquired until the Guildhall is activated in the Activation tab.'}</p>${groups}`
   :'<div class="ag-empty"><i class="fa-solid fa-image" aria-hidden="true"></i><p class="ag-empty__title">No decorations yet.</p><p class="ag-empty__text">Import a facilities file that includes Decoration records, in General Manager or under Advanced on the Facilities sub-tab.</p></div>';
  return `<div class="aghq-pane aghq-facpane">${guildBar(guild)}${tabs}<section class="aghq-subpanel" ${panel('decorations')}>${body}</section></div>`;
 }
 const cats=list.categories??[];
 const activeFilters=(v.status!==DEFAULT_VIEW.status?1:0)+(v.placement!==DEFAULT_VIEW.placement?1:0)+(v.category!==DEFAULT_VIEW.category?1:0);
 // Search, Sort and Group stay in the toolbar row; Status and Placement sit behind "Filters" (guidelines 5.1-5.2). Nothing to filter yet: no toolbar.
 const toolbar=list.total?`<div class="ag-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-catalog-search data-fac-filter="search" value="${esc(v.search)}" placeholder="Search facilities" aria-label="Search facilities"></label>
<div class="ag-toolbar__filters">${field('Sort',`<select data-fac-filter="sort">${opts(SORTS,v.sort)}</select>`)}
${field('Group',`<select data-fac-filter="group">${opts(GROUPS.map(([k,l])=>[k,k==='none'?'None':l]),v.group)}</select>`)}</div>
<span class="ag-toolbar__count" data-catalog-count>${list.shown} of ${plural(list.total,'facility','facilities')}</span></div>
${fold({key:'facility-filters',title:'Filters',count:activeFilters,open:activeFilters>0,body:`<div class="ag-toolbar__filters">${field('Status',`<select data-fac-filter="status">${opts([['all','All'],...CHIPS.map(x=>[x,x])],v.status)}</select>`)}
${field('Placement',`<select data-fac-filter="placement">${opts(PLACEMENTS.map(([k,l])=>[k,k==='all'?'Any':l]),v.placement)}</select>`)}
${field('Category',`<select data-fac-filter="category">${opts([['all','Any'],...cats.map(c=>[c,c])],v.category)}</select>`)}</div>`})}`:'';
 const empty=list.total?'<div class="ag-empty"><p class="ag-empty__title">Nothing matches.</p><p class="ag-empty__text">Change the search or the filters.</p></div>'
  :'<div class="ag-empty"><i class="fa-solid fa-warehouse" aria-hidden="true"></i><p class="ag-empty__title">No facility definitions yet.</p><p class="ag-empty__text">Import a facilities file in General Manager, or under Advanced below.</p></div>';
 const groups=list.groups.map(g=>`<section class="aghq-facgroup"><h4 class="ag-eyebrow">${esc(g.label)} (${g.rows.length})</h4><ul class="ag-rows">${g.rows.map(facilityCard).join('')}</ul></section>`).join('')||empty;
 // Decision HQ-07: the second importer stays, demoted to a labelled fold; General Manager is the primary path.
 const advanced=fold({key:'facility-import',title:'Advanced: import here, or use General Manager',open:Boolean(updatePreview),body:`<p class="aghq-hint">General Manager is the usual place to import facility files. Import adds the facilities in a JSON file that are not in the catalog yet and keeps the ones that are. Update definitions from a file replaces the definition (name, category, placements, description, GM notes, stages with their benefits and costs) of facilities already in the catalog, and keeps their copies, placements, unlocks and rank. It shows what will change first. Decoration records in the file are added and updated the same way and appear in the Decorations sub-tab.</p><div class="aghq-toolrow">${importHtml}${updateHtml}${manager?'<button type="button" class="ag-btn" data-action="open-manager"><i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i> Open General Manager</button>':''}</div>`});
 const hint=`<p class="aghq-hint">Unlock makes a facility eligible; Acquire +1 creates a copy to place in Guildhall Builder. Remove copy… and Lock again… take them back.${active?'':' Nothing can be unlocked or acquired until the Guildhall is activated in the Activation tab.'}</p>`;
 return `<div class="aghq-pane aghq-facpane" data-hq-section="catalog">${guildBar(guild)}${tabs}<section class="aghq-subpanel" ${panel('facilities')}>${updatePreview}${toolbar}${list.total?hint:''}${groups}${advanced}</section></div>`;
}

/** Plan rows (planFacilityUpdate) in display order, with the heading each group gets. */
export const UPDATE_GROUPS=Object.freeze([['updated','Updated'],['new','New'],['refused','Refused'],['unchanged','Unchanged']]);
/**
 * The "Update definitions from a file" preview card (0.19.0): counts first, then each group's facilities (refused ones with their reasons).
 * `plan` is planFacilityUpdate's result; null renders nothing. Buttons: Cancel (left) and the labelled action (right); the action still asks
 * to confirm, with Cancel as the default.
 */
export function updatePreviewHtml(plan){
 if(!plan)return '';
 const {counts,rows}=plan;
 const apply=counts.updated+counts.new;
 const chips=UPDATE_GROUPS.map(([k,label])=>`<span class="ag-badge${k==='refused'&&counts[k]?' ag-badge--warn':k==='updated'&&counts[k]?' ag-badge--accent':''}" data-update-count="${k}">${label} ${counts[k]}</span>`).join('');
 const group=([k,label])=>{
  const list=rows.filter(r=>r.action===k);if(!list.length)return '';
  const items=list.map(r=>`<li class="ag-row"><div class="ag-row__main"><span class="ag-row__title">${esc(r.name)}</span>${r.reasons.length?`<ul class="aghq-reasons">${r.reasons.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}${k==='updated'&&r.changes.length?`<span class="ag-row__meta">Changes: ${esc(r.changes.join(', '))}</span>`:''}</div></li>`).join('');
  // Unchanged is long and boring: a fold. The others show at once.
  return k==='unchanged'?fold({key:'facility-update-unchanged',title:label,count:list.length,body:`<ul class="ag-rows">${items}</ul>`})
   :`<section class="aghq-facgroup" data-update-group="${k}"><h4 class="ag-eyebrow">${label} (${list.length})</h4><ul class="ag-rows">${items}</ul></section>`;
 };
 const label=counts.updated?`Update ${plural(apply,'facility definition')}…`:`Add ${plural(apply,'facility definition')}…`;
 const lead=apply?`Nothing is written until you confirm. Copies, placements, unlocks and rank are kept.${counts.refused?' Refused facilities stay exactly as they are; the rest are applied.':''}`
  :counts.refused?'Nothing can be applied: every facility that differs would damage the Guildhall. Fix the file or the Guildhall and pick the file again.':'Nothing to update: every facility in the file is already up to date.';
 return `<section class="ag-card aghq-updateplan" data-update-preview><h3 class="ag-card__title">Update definitions from a file</h3><p class="aghq-hint">${esc(lead)}</p><p class="aghq-badges">${chips}</p>${UPDATE_GROUPS.map(group).join('')}<div class="ag-card__actions"><button type="button" class="ag-btn" data-action="update-cancel">Cancel</button>${apply?`<button type="button" class="ag-btn ag-btn--primary" data-action="update-apply">${esc(label)}</button>`:''}</div></section>`;
}
