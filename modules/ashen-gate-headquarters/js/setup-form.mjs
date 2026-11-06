// GM Setup: one Save Changes for Player Access, Guildhall/canvas settings and the rank table (D4). No Foundry globals.
import {fold} from './ag-html.mjs';
export const SETUP_FORM='setup';
const RANKS=[1,2,3,4,5];
const num=v=>Number(v);
/** The save_config payload read from the setup form (same shape the old config form sent). */
export function configPayload(data){
 return {name:data.get('name'),width:num(data.get('width')),height:num(data.get('height')),background:data.get('background'),background_fit:data.get('background_fit'),
  background_x:num(data.get('background_x')),background_y:num(data.get('background_y')),background_opacity:num(data.get('background_opacity'))};
}
/** The set_rank_table rules read from the setup form (same shape the old ranks form sent). */
export function rankRulesPayload(data){
 return RANKS.map(rank=>({shared_facility_slots:num(data.get(`slots_${rank}`)),orders_per_downtime:num(data.get(`orders_${rank}`)),
  unlock_refs:(typeof data.getAll==='function'?data.getAll(`unlock_${rank}`):[data.get(`unlock_${rank}`)]).map(v=>String(v||'')).join(',').split(',').map(x=>x.trim()).filter(Boolean)}));
}
const sameConfig=(c,p)=>String(p.name??'')===String(c.name??'')&&p.width===c.bounds?.width&&p.height===c.bounds?.height
 &&String(p.background??'')===String(c.background??'')&&String(p.background_fit??'')===String(c.background_fit||'contain')
 &&p.background_x===(c.background_x??50)&&p.background_y===(c.background_y??50)&&p.background_opacity===(c.background_opacity??100);
const sameRules=(rules,next)=>next.every((r,i)=>{const o=rules?.[i];return o&&r.shared_facility_slots===o.shared_facility_slots&&r.orders_per_downtime===o.orders_per_downtime
 &&[...r.unlock_refs].sort().join(',')===[...(o.unlock_refs??[])].sort().join(',');});
/**
 * What Save Changes must write: {access?, config?, rules?}. Only the parts that differ from the saved
 * state are included, so an unchanged section never adds a write. `data` is anything with get(name).
 */
export function setupChanges(state,accessEnabled,data){
 const out={};
 const access=data.get('player_access_enabled')==='on';
 if(access!==Boolean(accessEnabled))out.access=access;
 const config=configPayload(data);
 if(!sameConfig(state.config,config))out.config=config;
 const rules=rankRulesPayload(data);
 if(!sameRules(state.config.rank_rules,rules))out.rules=rules;
 return out;
}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const GROUP_TITLES=Object.freeze({Profession:'Profession workbenches',Decoration:'Decorations'});
const GROUP_ORDER=Object.freeze(['Profession','Decoration']);
const NOT_LISTED='Not in the catalog';
const OTHER='Other facilities';
/** Catalog facilities grouped by category for the unlock choices: [{key,title,items:[{id,name,checked}]}]. Unknown ticked ids go last. */
export function unlockGroups(catalog,rule){
 const checked=new Set(rule.unlock_refs??[]),known=new Set(catalog.map(d=>d.id)),by=new Map();
 for(const d of catalog){const cat=String(d.category??'').trim()||'';const key=cat||OTHER;if(!by.has(key))by.set(key,[]);by.get(key).push({id:d.id,name:d.name||'Unnamed facility',checked:checked.has(d.id)});}
 const keys=[...by.keys()].sort((a,b)=>{const ia=GROUP_ORDER.indexOf(a),ib=GROUP_ORDER.indexOf(b);return (ia<0?9:ia)-(ib<0?9:ib)||(a===OTHER)-(b===OTHER)||a.localeCompare(b);});
 const groups=keys.map(k=>({key:k,title:GROUP_TITLES[k]??k,items:by.get(k)}));
 const lost=[...checked].filter(x=>!known.has(x));
 if(lost.length)groups.push({key:NOT_LISTED,title:NOT_LISTED,items:lost.map(id=>({id,name:'Facility not in the catalog',checked:true}))});
 return groups;
}
/** One labelled fold per rank: "Facilities unlocked at rank N" with the ticked count; checkbox names stay unlock_N. */
export function rankUnlocksFold(rule,catalog){
 const groups=unlockGroups(catalog,rule),name=`unlock_${rule.rank}`;
 const count=groups.reduce((n,g)=>n+g.items.filter(i=>i.checked).length,0);
 const body=groups.length?`<div class="aghq-unlock-groups" role="group" aria-label="Rank ${rule.rank} auto-unlocked facilities">${groups.map(g=>`<section class="aghq-unlock-group" data-unlock-group><div class="aghq-unlock-head"><h4 class="ag-eyebrow">${esc(g.title)} (${g.items.length})</h4><span class="aghq-unlock-all"><button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-action="unlock-group" data-mode="all" aria-label="Select all in ${esc(g.title)} for rank ${rule.rank}">Select all</button><button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-action="unlock-group" data-mode="none" aria-label="Select none in ${esc(g.title)} for rank ${rule.rank}">Select none</button></span></div><div class="aghq-unlock-grid">${g.items.map(i=>`<label class="aghq-check"><input type="checkbox" name="${name}" value="${esc(i.id)}" ${i.checked?'checked':''}><span>${esc(i.name)}</span></label>`).join('')}</div></section>`).join('')}</div>`
  :'<p class="aghq-hint">No facilities imported yet.</p>';
 return fold({key:`rank-unlocks-${rule.rank}`,title:`Facilities unlocked at rank ${rule.rank}`,count,body});
}
/** Keeps a fold's count equal to its ticked boxes (called after any change in the setup form). */
export function refreshUnlockCount(box){
 const d=box?.closest?.('details.ag-fold');if(!d||!String(box.name||'').startsWith('unlock_'))return;
 const c=d.querySelector('.ag-fold__count');if(c)c.textContent=String(d.querySelectorAll('input[type="checkbox"][name^="unlock_"]:checked').length);
}
/** Select all / none for one category group inside a rank fold; returns true when something changed. */
export function setGroupChecked(button,checked){
 const boxes=[...(button?.closest?.('[data-unlock-group]')?.querySelectorAll?.('input[type="checkbox"]')??[])];
 let changed=false;for(const b of boxes)if(b.checked!==checked){b.checked=checked;changed=true;}
 if(boxes[0])refreshUnlockCount(boxes[0]);return changed;
}
