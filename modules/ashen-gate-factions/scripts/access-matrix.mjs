// Access matrix (GM only): who can see which faction or deity, for the whole party and each character at once.
// Pure JS, no Foundry globals. It reads the same stored fields the per-person editor reads (discovery and membership) and
// writes them through the same setters (setKnown, setMember, setDeityKnown from membership.mjs), so nothing diverges.
// States are the ones that already exist, none are new:
//   faction: Hidden (not shown), Known (shown, not recruited), Recruited (shown and a member: standing, ranks, rewards)
//   deity:   Hidden, Known (deities have no membership)
// A character's state is the higher of what the whole party has and what that character has on their own, so a character
// cannot be set below what the whole party already gives them; that cell is read-only and says "via the whole party".
import {esc} from './ag-dialogs.mjs';
import {setKnown,setMember,setDeityKnown,normalizeMembership,isPartyMember,isMember} from './membership.mjs';

export const PARTY_ROW='party';
export const STATE_LABEL=Object.freeze({hidden:'Hidden',known:'Known',member:'Recruited'});
const LEVEL=Object.freeze({hidden:0,known:1,member:2});
const STATE_OF=['hidden','known','member'];
export const FACTION_STATES=Object.freeze(['hidden','known','member']);
export const DEITY_STATES=Object.freeze(['hidden','known']);
export const statesFor=kind=>kind==='deity'?DEITY_STATES:FACTION_STATES;
export const GROUP_LABEL=Object.freeze({faction:'Factions',deity:'Pantheons'});
export const DEFAULT_FILTERS=Object.freeze({character:'all',kind:'all',column:'all',state:'all'});
export const cellKey=(col,row)=>`${col}|${row}`;
export const splitKey=key=>{const i=String(key).indexOf('|');return[key.slice(0,i),key.slice(i+1)];};
const GM_ERROR='GM authorization required.';

const ids=a=>Array.isArray(a)?a.filter(x=>typeof x==='string'&&x):[];
const norm=e=>({id:e.id,name:e.name||(e.kind==='deity'?'Unnamed deity':'Unnamed faction'),kind:e.kind==='deity'?'deity':'faction',
  discovery:{party:Boolean(e.discovery?.party),actors:ids(e.discovery?.actors)},membership:normalizeMembership(e.membership)});

/** Highest level an entity of this kind can reach. */
const topLevel=kind=>kind==='deity'?1:2;
/** What the whole party has (level 0 to 2). */
export function partyLevel(e){
  if(!e.discovery.party)return 0;
  return e.kind==='deity'?1:(isPartyMember(e)?2:1);
}
/** What one character has on their own, ignoring the whole party. */
export function ownLevel(e,actorId){
  const known=e.discovery.actors.includes(actorId);
  if(e.kind==='deity')return known?1:0;
  if(known)return e.membership.actors.includes(actorId)?2:1;
  return e.discovery.party&&e.membership.actors.includes(actorId)?2:0;
}
/** What the character actually sees: the higher of the party's level and their own. Matches isMember / discoverable. */
export function effectiveLevel(e,actorId){
  const own=ownLevel(e,actorId),party=partyLevel(e);
  if(e.kind!=='deity'&&isMember(e,actorId))return 2;
  return Math.max(own,party);
}

const sortEntities=list=>[...list].map(norm).sort((a,b)=>(a.kind===b.kind?0:a.kind==='faction'?-1:1)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
const plural=(n,one,many)=>n===1?one:many;
export const summarySentence=(name,total,access,recruited,kind)=>
  !total?`No characters yet for ${name}`
  :`${access} of ${total} ${plural(total,'character has','characters have')} access to ${name}${kind==='faction'&&recruited?` (${recruited} recruited)`:''}`;

/**
 * The matrix model.
 *  entities: [{id,name,kind:'faction'|'deity',discovery:{party,actors},membership?:{party,actors}}]
 *  actors:   [{id,name}] the characters (the party's assigned characters)
 *  draft:    {[columnId]:{[rowId]:state}} staged changes, rowId is a character id or PARTY_ROW; a character's staged state is the target state
 *  filters:  {character,kind,column,state}; selection: [cellKey]
 * Filters and selection only change what is shown; `changes` and the summaries always cover every column and character.
 */
export function buildAccessMatrix({entities=[],actors=[],draft={},filters={},selection=[]}={}){
  const f={...DEFAULT_FILTERS,...filters},cols=sortEntities(entities),people=[...actors].map(a=>({id:a.id,name:a.name||'Unnamed character'}));
  const sel=new Set(selection);
  const rowsAll=[{id:PARTY_ROW,name:'Whole party',isParty:true},...people.map(p=>({...p,isParty:false}))];
  const cells=new Map(),changes=[],columns=[];
  for(const e of cols){
    const baseParty=partyLevel(e),stagedParty=LEVEL[draft[e.id]?.[PARTY_ROW]]??baseParty,max=topLevel(e.kind);
    const stagedPartyLevel=Math.min(stagedParty,max);
    for(const r of rowsAll){
      let base,staged,own,floor;
      if(r.isParty){base=baseParty;staged=stagedPartyLevel;own=baseParty;floor=0;}
      else{
        base=effectiveLevel(e,r.id);own=ownLevel(e,r.id);floor=stagedPartyLevel;
        const entry=LEVEL[draft[e.id]?.[r.id]];
        staged=Math.min(Math.max(entry??own,floor),max);
      }
      const allowed=statesFor(e.kind).filter(s=>LEVEL[s]>=floor);
      const viaParty=!r.isParty&&staged>0&&staged===floor&&(draft[e.id]?.[r.id]===undefined?own:Math.max(LEVEL[draft[e.id][r.id]]??0,0))<staged;
      const cell={col:e.id,row:r.id,base:STATE_OF[base],state:STATE_OF[staged],changed:staged!==base,floor,allowed,
        locked:allowed.length<2,viaParty,kind:e.kind,colName:e.name,rowName:r.name,selected:sel.has(cellKey(e.id,r.id))};
      cells.set(cellKey(e.id,r.id),cell);
      if(cell.changed)changes.push({col:e.id,row:r.id,from:cell.base,to:cell.state,kind:e.kind});
    }
    const chars=people.map(p=>cells.get(cellKey(e.id,p.id)));
    const access=chars.filter(c=>LEVEL[c.state]>=1).length,recruited=chars.filter(c=>c.state==='member').length;
    const party=cells.get(cellKey(e.id,PARTY_ROW));
    const everyone=LEVEL[party.state]>=1||(chars.length>0&&chars.every(c=>LEVEL[c.state]>=1));
    columns.push({id:e.id,name:e.name,kind:e.kind,access,recruited,total:people.length,everyone,
      summary:summarySentence(e.name,people.length,access,recruited,e.kind)});
  }
  // Filters (view only).
  const show=cell=>f.state==='all'||cell.state===f.state;
  let visCols=columns.filter(c=>(f.kind==='all'||c.kind===f.kind)&&(f.column==='all'||c.id===f.column));
  let visRows=rowsAll.filter(r=>f.character==='all'||r.id===f.character);
  if(f.state!=='all'){
    visCols=visCols.filter(c=>visRows.some(r=>show(cells.get(cellKey(c.id,r.id)))));
    visRows=visRows.filter(r=>visCols.some(c=>show(cells.get(cellKey(c.id,r.id)))));
  }
  const groups=['faction','deity'].map(kind=>({kind,label:GROUP_LABEL[kind],count:visCols.filter(c=>c.kind===kind).length})).filter(g=>g.count);
  const rows=visRows.map(r=>{
    const mine=columns.map(c=>cells.get(cellKey(c.id,r.id)));
    const has=mine.filter(c=>LEVEL[c.state]>=1).length;
    const visibleCells=visCols.map(c=>cells.get(cellKey(c.id,r.id)));
    const editable=visibleCells.filter(c=>!c.locked);
    return {id:r.id,name:r.name,isParty:r.isParty,
      meta:r.isParty?'Everyone, including characters added later':`Access to ${has} of ${columns.length}`,
      cells:visibleCells,allSelected:editable.length>0&&editable.every(c=>c.selected)};
  });
  for(const c of visCols){const mine=visRows.map(r=>cells.get(cellKey(c.id,r.id))).filter(x=>!x.locked);c.allSelected=mine.length>0&&mine.every(x=>x.selected);}
  const liveKeys=new Set(rows.flatMap(r=>r.cells.filter(c=>!c.locked).map(c=>cellKey(c.col,c.row))));
  const selected=[...sel].filter(k=>liveKeys.has(k));
  return {columns:visCols,allColumns:columns,groups,rows,characters:people,cells,changes,selected,
    hasData:columns.length>0,filters:f,
    columnOptions:columns.map(c=>({id:c.id,name:c.name,kind:c.kind})),
    shown:`${rows.filter(r=>!r.isParty).length} of ${people.length} characters, ${visCols.length} of ${columns.length} columns`};
}

// ---------- Staging (all pure: they return a new draft) ----------
const clone=d=>{const out={};for(const [c,rows] of Object.entries(d??{}))out[c]={...rows};return out;};
function put(d,col,row,state,base){
  const rows=d[col]??={};
  if(state===base)delete rows[row];else rows[row]=state;
  if(!Object.keys(rows).length)delete d[col];
}
/** Stage one cell. Returns {draft,changed,skipped}; skipped is why nothing was staged ('locked', 'invalid') or null. A state equal to the saved one removes the staged entry. */
export function stageCell(draft,matrix,col,row,state){
  const cell=matrix.cells.get(cellKey(col,row));
  if(!cell||!(state in LEVEL))return {draft,changed:false,skipped:'invalid'};
  if(!cell.allowed.includes(state))return {draft,changed:false,skipped:cell.locked?'locked':'invalid'};
  const next=clone(draft),before=JSON.stringify(draft);
  put(next,col,row,state,cell.base);
  return {draft:next,changed:JSON.stringify(next)!==before,skipped:null};
}
/** Stage the same state on many cells. Cells that cannot take it (a deity cannot be recruited, a cell the whole party already covers) are skipped and counted. */
export function stageMany(draft,matrix,keys,state){
  let next=draft,changed=0,skipped=0;
  for(const key of keys){
    const [col,row]=splitKey(key),r=stageCell(next,matrix,col,row,state);
    if(r.skipped)skipped++;else if(r.changed)changed++;
    next=r.draft;
  }
  return {draft:next,changed,skipped};
}
/** Column action. reveal: the whole party Known (only if nobody has it yet at party level); hide: whole party and every character Hidden. */
export function stageEveryone(draft,matrix,col,mode){
  const c=matrix.allColumns.find(x=>x.id===col);
  if(!c)return {draft,changed:0,skipped:0};
  if(mode==='reveal'){
    const party=matrix.cells.get(cellKey(col,PARTY_ROW));
    return LEVEL[party.state]>=1?{draft,changed:0,skipped:0}:stageMany(draft,matrix,[cellKey(col,PARTY_ROW)],'known');
  }
  // Whole party first, then every character with access. Character entries go straight into the draft: the matrix was built
  // before the party was staged, so its "allowed" lists still reflect the old party level.
  let next=draft,changed=0;
  const party=stageCell(next,matrix,col,PARTY_ROW,'hidden');next=party.draft;if(party.changed)changed++;
  for(const p of matrix.characters){
    const r=putHidden(next,col,p.id,matrix.cells.get(cellKey(col,p.id)).base);
    next=r.draft;if(r.changed)changed++;
  }
  return {draft:next,changed,skipped:0};
}
function putHidden(draft,col,row,base){const next=clone(draft);put(next,col,row,'hidden',base);return {draft:next,changed:JSON.stringify(next)!==JSON.stringify(draft),skipped:null};}

// ---------- Selection ----------
export function toggleKeys(selection,keys,on){
  const set=new Set(selection);
  for(const k of keys)if(on)set.add(k);else set.delete(k);
  return [...set];
}
/** Keys of the editable, visible cells in a row or a column of the matrix. */
export const rowKeys=(matrix,rowId)=>(matrix.rows.find(r=>r.id===rowId)?.cells??[]).filter(c=>!c.locked).map(c=>cellKey(c.col,c.row));
export const columnKeys=(matrix,colId)=>matrix.rows.flatMap(r=>r.cells).filter(c=>c.col===colId&&!c.locked).map(c=>cellKey(c.col,c.row));
/** Row-major keys of the visible editable cells, for shift-click ranges. */
export const orderedKeys=matrix=>matrix.rows.flatMap(r=>r.cells.filter(c=>!c.locked).map(c=>cellKey(c.col,c.row)));
export function rangeKeys(matrix,from,to){
  const all=orderedKeys(matrix),a=all.indexOf(from),b=all.indexOf(to);
  if(a<0||b<0)return b<0?[]:[to];
  // A rectangle between the two cells (rows and columns), not a run through the list.
  const cols=matrix.columns.map(c=>c.id),rows=matrix.rows.map(r=>r.id);
  const [fc,fr]=splitKey(from),[tc,tr]=splitKey(to);
  const c0=Math.min(cols.indexOf(fc),cols.indexOf(tc)),c1=Math.max(cols.indexOf(fc),cols.indexOf(tc));
  const r0=Math.min(rows.indexOf(fr),rows.indexOf(tr)),r1=Math.max(rows.indexOf(fr),rows.indexOf(tr));
  return all.filter(k=>{const [c,r]=splitKey(k),ci=cols.indexOf(c),ri=rows.indexOf(r);return ci>=c0&&ci<=c1&&ri>=r0&&ri<=r1;});
}

// ---------- Saving ----------
/** What Save Changes writes: one entry per staged cell whose target differs from the saved state, party first. */
export function planChanges(matrix,draft){
  const out=[];
  for(const [col,rows] of Object.entries(draft??{}))for(const [row,state] of Object.entries(rows)){
    const cell=matrix.cells.get(cellKey(col,row));
    if(!cell||cell.base===state)continue;
    out.push(row===PARTY_ROW?{factionId:col,party:true,state}:{factionId:col,actorId:row,state});
  }
  return out.sort((a,b)=>(b.party?1:0)-(a.party?1:0));
}
/** How many staged cells would take a recruit away (hiding, or dropping Recruited to Known), so the GM is asked first. */
export const removalCount=matrix=>matrix.changes.filter(c=>c.from==='member'&&c.to!=='member').length;

export function validateAccessChanges(changes){
  if(!Array.isArray(changes))throw TypeError('changes must be a list.');
  return changes.map(c=>{
    if(!c||typeof c.factionId!=='string'||!c.factionId)throw TypeError('Each change needs a faction or deity.');
    const party=c.party===true,actor=typeof c.actorId==='string'&&c.actorId;
    if(party===Boolean(actor))throw TypeError('Each change needs either party:true or an actorId.');
    if(!(c.state in LEVEL))throw TypeError('State must be hidden, known or member.');
    return party?{factionId:c.factionId,party:true,state:c.state}:{factionId:c.factionId,actorId:c.actorId,state:c.state};
  });
}
/**
 * Write the staged states onto one faction or deity record, with the setters the per-person editor uses. Mutates and returns `entity`
 * (a full faction object; only discovery and membership change). GM only: anyone else is refused here, not just by hidden buttons.
 */
export function applyAccessToEntity(entity,changes,{isGM=false}={}){
  if(isGM!==true)throw Error(GM_ERROR);
  const deity=entity?.entity_type==='Deity'||entity?.kind==='deity';
  const list=validateAccessChanges(changes).sort((a,b)=>(b.party?1:0)-(a.party?1:0));
  for(const c of list){
    const scope=c.party?{party:true}:{actorId:c.actorId};
    if(deity){
      if(c.state==='member')throw TypeError('A deity cannot be recruited.');
      setDeityKnown(entity,{...scope,on:c.state==='known'});
    }else if(c.state==='hidden')setKnown(entity,{...scope,on:false});
    else if(c.state==='known'){setKnown(entity,{...scope,on:true});setMember(entity,{...scope,on:false});}
    else setMember(entity,{...scope,on:true});
  }
  return entity;
}

// ---------- Rendering ----------
const opt=(value,label,sel)=>`<option value="${esc(value)}"${sel?' selected':''}>${esc(label)}</option>`;
const sentence=c=>`${c.rowName}, ${c.colName}`;
function cellHtml(c){
  const label=STATE_LABEL[c.state],was=c.changed?`<span class="agf-hint agf-access__was">was ${esc(STATE_LABEL[c.base])}</span>`:'';
  const badge=c.changed?'<span class="ag-badge ag-badge--accent">Changed</span>':'';
  const via=c.viaParty?'<span class="agf-hint">via the whole party</span>':'';
  const cls=`agf-access__cell${c.changed?' is-changed':''}${c.locked?' is-locked':''}`;
  if(c.locked)return `<td class="${cls}" data-state="${c.state}"><span class="agf-access__state"><span class="ag-badge">${esc(label)}</span>${badge}</span>${via}${was}</td>`;
  const pick=`<input type="checkbox" data-access-pick="cell" data-col="${esc(c.col)}" data-row="${esc(c.row)}" data-focus="pick:${esc(c.col)}:${esc(c.row)}" aria-label="Select ${esc(sentence(c))}"${c.selected?' checked':''}>`;
  const select=`<select data-access-cell data-col="${esc(c.col)}" data-row="${esc(c.row)}" data-focus="cell:${esc(c.col)}:${esc(c.row)}" aria-label="Access for ${esc(sentence(c))}">${c.allowed.map(s=>opt(s,STATE_LABEL[s],s===c.state)).join('')}</select>`;
  return `<td class="${cls}" data-state="${c.state}"><span class="agf-access__control">${pick}${select}</span>${badge}${via}${was}</td>`;
}
/** The whole matrix region as HTML (toolbar, selection bar, table, summary, footer). `ui`: {setTo,summaryOpen}. */
export function accessHtml(m,ui={}){
  const f=m.filters,n=m.changes.length,setTo=ui.setTo&&ui.setTo in LEVEL?ui.setTo:'known';
  const kinds=[['all','Factions and pantheons'],['faction','Factions only'],['deity','Pantheons only']];
  const states=[['all','Any state'],...FACTION_STATES.map(s=>[s,STATE_LABEL[s]])];
  const filters=`<div class="ag-toolbar agf-access__toolbar"><div class="ag-toolbar__filters">
    <select data-access-filter="character" data-focus="filter:character" aria-label="Character">${[opt('all','All characters',f.character==='all'),...m.characters.map(p=>opt(p.id,p.name,f.character===p.id))].join('')}</select>
    <select data-access-filter="kind" data-focus="filter:kind" aria-label="Show">${kinds.map(([v,l])=>opt(v,l,f.kind===v)).join('')}</select>
    <select data-access-filter="column" data-focus="filter:column" aria-label="Faction or deity">${[opt('all','All factions and deities',f.column==='all'),...m.columnOptions.map(c=>opt(c.id,c.name,f.column===c.id))].join('')}</select>
    <select data-access-filter="state" data-focus="filter:state" aria-label="State">${states.map(([v,l])=>opt(v,l,f.state===v)).join('')}</select>
    </div><span class="ag-toolbar__count" role="status">${esc(m.shown)}</span></div>`;
  const count=m.selected.length;
  const bulk=`<div class="agf-access__bulk" data-access-bulk${count?'':' hidden'}><span role="status">${count} ${count===1?'cell':'cells'} selected</span>
    <label class="ag-field ag-field--inline">Set selected to…<select name="access-set" data-access-setto data-focus="setto" aria-label="Set selected to">${FACTION_STATES.map(s=>opt(s,STATE_LABEL[s],s===setTo)).join('')}</select></label>
    <button type="button" class="ag-btn ag-btn--sm" data-action="accessApply" data-focus="apply">Apply to selected</button>
    <button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-action="accessClear" data-focus="clear">Clear selection</button></div>`;
  let table='';
  if(!m.hasData)table='<div class="ag-empty"><i class="fa-solid fa-key" aria-hidden="true"></i><p class="ag-empty__title">No factions or deities yet</p><p class="ag-empty__text">Create one in the Factions tab, then come back to choose who can see it.</p></div>';
  else if(!m.columns.length||!m.rows.length)table='<div class="ag-empty"><i class="fa-solid fa-filter" aria-hidden="true"></i><p class="ag-empty__title">Nothing matches</p><p class="ag-empty__text">No character and faction or deity match these filters.</p><button type="button" class="ag-btn ag-btn--sm" data-action="accessClearFilters" data-focus="clearfilters">Clear filters</button></div>';
  else{
    const head1=`<tr><th scope="col" class="agf-access__corner" rowspan="2">Character</th>${m.groups.map(g=>`<th scope="colgroup" colspan="${g.count}" class="agf-access__group">${esc(g.label)}</th>`).join('')}</tr>`;
    const head2=`<tr>${m.columns.map(c=>`<th scope="col" class="agf-access__col"><span class="agf-access__colname"><input type="checkbox" data-access-pick="col" data-col="${esc(c.id)}" data-focus="pickcol:${esc(c.id)}" aria-label="Select every cell for ${esc(c.name)}"${c.allSelected?' checked':''}> <span>${esc(c.name)}</span></span>
      <span class="agf-access__count">${esc(c.access)} of ${esc(c.total)} ${c.total===1?'character':'characters'}${c.kind==='faction'&&c.recruited?`, ${esc(c.recruited)} recruited`:''}</span>
      <button type="button" class="ag-btn ag-btn--sm" data-action="accessEveryone" data-col="${esc(c.id)}" data-mode="${c.everyone?'hide':'reveal'}" data-focus="every:${esc(c.id)}" aria-label="${c.everyone?'Hide from':'Reveal to'} everyone: ${esc(c.name)}">${c.everyone?'Hide from everyone':'Reveal to everyone'}</button></th>`).join('')}</tr>`;
    const body=m.rows.map(r=>`<tr${r.isParty?' class="agf-access__party"':''}><th scope="row" class="agf-access__row"><span class="agf-access__rowname"><input type="checkbox" data-access-pick="row" data-row="${esc(r.id)}" data-focus="pickrow:${esc(r.id)}" aria-label="Select every cell for ${esc(r.name)}"${r.allSelected?' checked':''}> <span>${esc(r.name)}</span></span><span class="agf-hint">${esc(r.meta)}</span></th>${r.cells.map(cellHtml).join('')}</tr>`).join('');
    table=`<div class="ag-table-wrap agf-access__wrap" role="region" tabindex="0" aria-label="Access matrix: characters by factions and pantheons" data-access-scroll data-focus="wrap"><table class="ag-table agf-access__table"><thead>${head1}${head2}</thead><tbody>${body}</tbody></table></div>`;
  }
  const summary=m.allColumns.length?`<details class="agf-details agf-access__summary" data-access-summary${ui.summaryOpen?' open':''}><summary data-focus="summary">Who has access to what</summary><ul>${m.allColumns.map(c=>`<li>${esc(c.summary)}</li>`).join('')}</ul></details>`:'';
  const footer=`<footer class="ag-footer agf-editor__footer"><button type="button" class="ag-btn ag-btn--ghost" data-action="cancelAccess" data-focus="cancel"${n?'':' disabled'}>Cancel</button><span class="ag-footer__status" role="status"${n?' data-ag-dirty="true"':''}>${n?'Unsaved changes':''}</span><button type="button" class="ag-btn ag-btn--primary" data-action="saveAccess" data-focus="save"${n?'':' disabled'}>Save Changes</button></footer>`;
  const hint='<p class="agf-hint agf-access__hint">Known means the faction or deity is shown to the player. Recruited also shows standing, ranks, rewards and history. The Whole party row covers every character; a character cannot be set below what the whole party already has. Choose cells, then set them together, or change a cell on its own. Nothing is written until you press Save Changes.</p>';
  return `<div class="agf-access__body ag-scroll" data-agf-scroll="access">${filters}${bulk}${table}${summary}${hint}</div>${footer}`;
}

/**
 * Replace the region's HTML without moving the viewer: the matrix's scroll (both axes), the pane's scroll and the focused
 * control (found again by its data-focus token) are put back. `host` is the element that holds accessHtml().
 */
export function replaceKeepingView(host,html){
  if(!host)return;
  const scrollers=()=>[...host.querySelectorAll?.('[data-access-scroll],[data-agf-scroll]')??[]];
  const keep=scrollers().map(el=>({key:el.dataset?.accessScroll!==undefined?'access-scroll':el.dataset?.agfScroll,top:el.scrollTop,left:el.scrollLeft}));
  const active=host.ownerDocument?.activeElement,token=active&&host.contains?.(active)?active.dataset?.focus:null;
  host.innerHTML=html;
  for(const el of scrollers()){
    const key=el.dataset?.accessScroll!==undefined?'access-scroll':el.dataset?.agfScroll,was=keep.find(k=>k.key===key);
    if(was){el.scrollTop=was.top;el.scrollLeft=was.left;}
  }
  if(token){
    const target=[...host.querySelectorAll('[data-focus]')].find(el=>el.dataset.focus===token);
    target?.focus?.({preventScroll:true});
  }
}
