import {ensurePersonnel,registerHireling,setHirelingWorking,departHireling,assignHireling,unassignHireling,ensureInstallationSlots} from './hirelings.mjs';
/** Headquarters pure state logic: no Foundry/DOM dependencies. */
export const MODULE_ID = "ashen-gate-headquarters";
export const FORMAT = "aghq-state/0.1";
export const COPY_KEY = /^[a-z][a-z0-9_-]*$/;
export const FAC_ID = /^FAC-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const HQ_ID = /^HQ-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const LOC_ID = /^LOC-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const LEASE_MS = 120000;
const clone = data => structuredClone(data);
const integer = (value, label, min=0, max=10000) => {
  if (!Number.isInteger(value) || value<min || value>max) throw Error(`${label} must be an integer between ${min} and ${max}.`);
  return value;
};
const safeText = (value, label, max=160) => {
  if (typeof value!=="string" || !value.trim() || value.length>max) throw Error(`Invalid ${label}.`);
  return value.trim();
};
const validateAsset = value => {
  if (value===null || value==="") return "";
  const str=safeText(value,"artwork path",500);
  if (/^(?:https?:\/\/[^\s]+|(?:modules|worlds|systems|assets|icons)\/[^\s]+)$/i.test(str) && !/["'<>]/.test(str)) return str;
  throw Error("Artwork must be a Foundry data path or HTTPS URL, without HTML.");
};
const collision = (a,b) => a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y;
export const demoCatalog = () => [
  {id:"FAC-DEMO-FORGE",entity_type:"Facility",status:"draft",version:"0.1.0",provenance:{sources:["synthetic builder demo"]},visibility:"player",refs:[],scope:"generic_rules",name:"Demo Forge",category:"Profession",placements:["shared"],stages:[{key:"base",label:"Basic",width:4,height:3,staffing_slots:1,art:"",benefits:[{name:"Workshop Access (demo)",recipient:"guild",description:"Informational demonstration only."}]},{key:"improved",label:"Expanded",width:5,height:4,staffing_slots:2,art:"",benefits:[]}]},
  {id:"FAC-DEMO-STUDY",entity_type:"Facility",status:"draft",version:"0.1.0",provenance:{sources:["synthetic builder demo"]},visibility:"player",refs:[],scope:"generic_rules",name:"Demo Study",category:"Administrative",placements:["shared","personal"],stages:[{key:"base",label:"Basic",width:3,height:3,staffing_slots:0,art:"",benefits:[]}]},
  {id:"FAC-DEMO-DESK",entity_type:"Facility",status:"draft",version:"0.1.0",provenance:{sources:["synthetic builder demo"]},visibility:"player",refs:[],scope:"generic_rules",name:"Demo Writing Desk",category:"Personal",placements:["personal"],stages:[{key:"base",label:"Basic",width:2,height:2,staffing_slots:0,art:"",benefits:[]}]}
];
export const demoDecorations = () => [
  {id:"FAC-DECOR-DEMO-RUG",entity_type:"Decoration",status:"draft",version:"0.1.0",provenance:{sources:["synthetic builder demo"]},visibility:"player",refs:[],scope:"generic_rules",name:"Demo Rug",description:"A plain test rug.",width:2,height:2}
];
export const rankRules = () => Array.from({length:5},(_,i)=>({rank:i+1,shared_facility_slots:2,orders_per_downtime:2,unlock_refs:[]}));
export function emptyState(){return {format:FORMAT,active:false,core:null,config:{name:"Guildhall",bounds:{width:24,height:18},cell_px:44,background:"",background_fit:"contain",background_x:50,background_y:50,background_opacity:100,rank_rules:rankRules(),manual_unlock_refs:[]},catalog:[],inventory:[],decor_catalog:[],decor_inventory:[],decor_placed:[],personal_layouts:{},editor_lease:null,personnel:{format:"aghq-personnel/0.1",hirelings:[]},state_revision:0};}
export const site = s => s.core?.headquarters_states?.[0];
export const rankConfig = s => s.config.rank_rules[s.core?.guild_state?.rank-1 || 0];
export const facilities = s => new Map(s.catalog.map(d=>[d.id,d]));
/** Installed facilities in a room, which is what uses a slot. A facility whose definition is missing still counts. Decorations never do. */
export const slotsUsed = (s,roomKey) => (site(s)?.installations??[]).filter(i=>i.room_key===roomKey).length;
/** Decoration objects (0.21.0): a separate record type from facilities. Cosmetic and without function: no stages, upkeep, staffing or slots. */
export const decorations = s => new Map((s.decor_catalog??[]).map(d=>[d.id,d]));
/** A facility or decoration definition by id (both share the FAC- id family, the unlock lists and the acquire/lock/remove-copy actions). */
export const findDef = (s,ref) => facilities(s).get(ref) ?? decorations(s).get(ref);
export const isDecorationRef = (s,ref) => decorations(s).has(ref);
/** A placed decoration by its copy key, or undefined. */
export const placedDecoration = (s,key) => (s.decor_placed??[]).find(p=>p.key===key);
/** Placed decorations in one room ('common' = the shared Guildhall). */
export const decorationsIn = (s,roomKey) => (s.decor_placed??[]).filter(p=>p.room_key===roomKey);
export const owned = s => new Map(s.inventory.map(d=>[d.key,d]));
export const stageFor = (s, entry) => {
  const def=facilities(s).get(entry.facility_ref);
  if(!def)throw Error('A facility definition is missing from the catalog.');
  const stage=def.stages.find(t=>t.key===entry.stage_key);
  if(!stage)throw Error('An upgrade stage is missing from the facility definition.');
  return {def,stage};
};
export const getPlacement = (stage,x,y,rotation) => {
  const angle=integer(rotation,"Rotation",0,270);
  if(angle%90!==0)throw Error("Rotation must use 90° steps.");
  return {x:integer(x,"X coordinate"),y:integer(y,"Y coordinate"),rotation:angle,width:angle%180?stage.height:stage.width,height:angle%180?stage.width:stage.height};
};
/** Optional text fields on a Facility (0.19.0): `description` is player-visible, `gm_notes` is GM-only and never reaches a player. */
export const DESCRIPTION_MAX=600, GM_NOTES_MAX=800;
export const COST_MAX=Object.freeze({gp:10000000,days:36500,upkeep_gp:10000000});
const optionalText=(value,label,max)=>{if(value===undefined)return;if(typeof value!=="string"||value.length>max)throw Error(`${label} must be text of at most ${max} characters.`);};
/** A stage `cost` is informational only: {gp, days, upkeep_gp?}, whole numbers >= 0. Headquarters never charges it. */
export function validateCost(cost,label="Cost"){
  if(!cost||typeof cost!=="object"||Array.isArray(cost))throw Error(`${label} must be an object with gp and days.`);
  for(const key of Object.keys(cost))if(!Object.hasOwn(COST_MAX,key))throw Error(`${label} has an unknown field "${key}".`);
  for(const key of ["gp","days"])if(!Number.isInteger(cost[key])||cost[key]<0||cost[key]>COST_MAX[key])throw Error(`${label} ${key} must be a whole number from 0 to ${COST_MAX[key]}.`);
  if(cost.upkeep_gp!==undefined&&(!Number.isInteger(cost.upkeep_gp)||cost.upkeep_gp<0||cost.upkeep_gp>COST_MAX.upkeep_gp))throw Error(`${label} upkeep_gp must be a whole number from 0 to ${COST_MAX.upkeep_gp}.`);
  return true;
}
export function validateDefinition(def){
  if(!def || typeof def!=="object" || !FAC_ID.test(def.id||"") || def.entity_type!=="Facility" || !Array.isArray(def.refs) || !Array.isArray(def.provenance?.sources)) throw Error("Facility needs a valid source identity and shared metadata.");
  safeText(def.name,"facility name");
  if(String(def.category??"").trim().toLowerCase()==="decoration")throw Error('A decoration is not a facility. Give it entity_type "Decoration" (no stages, placements or category).');
  optionalText(def.description,"Description",DESCRIPTION_MAX);optionalText(def.gm_notes,"GM notes",GM_NOTES_MAX);
  if(def.visibility!=="player") throw Error("Only player-visible facility definitions can be stored. Do not import GM secrets.");
  if(!['draft','approved','proposed'].includes(def.status)||typeof def.version!=='string'||!def.version||!['generic_rules','setting_adapter'].includes(def.scope))throw Error("Invalid definition status, version or scope.");
  for(const r of def.refs){if(!r||typeof r.relation!=='string'||!r.relation||typeof r.target_id!=='string'||!(/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/).test(r.target_id)||!['required','optional'].includes(r.mode))throw Error("Invalid typed facility reference.");}
  if(!Array.isArray(def.placements) || !def.placements.length || def.placements.some(x=>!['shared','personal'].includes(x))) throw Error("A facility must allow shared and/or personal placement.");
  if(!Array.isArray(def.stages) || !def.stages.length || def.stages.length>20) throw Error("A facility must have 1–20 stages.");
  const keys=new Set();
  for(const t of def.stages){if(!COPY_KEY.test(t.key||"")||keys.has(t.key))throw Error("Invalid or duplicate upgrade key.");keys.add(t.key);integer(t.width,"Width",1,100);integer(t.height,"Height",1,100);integer(t.staffing_slots,"Staffing slots",0,100);validateAsset(t.art||"");if(t.cost!==undefined)validateCost(t.cost,`Stage "${t.key}" cost`);if(!Array.isArray(t.benefits))throw Error("Benefits must be an array.");
   for(const b of t.benefits){if(typeof b.name!=='string'||!b.name||typeof b.description!=='string'||!['guild','facility','individual','room_owner'].includes(b.recipient))throw Error("Benefits require name, description and an allowed recipient.");}}
  return true;
}
/** Decoration objects (0.21.0): cosmetic things players place in rooms. Id family FAC-DECOR-*; the fields below are the whole record. */
export const DECOR_ID = /^FAC-DECOR-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const DECOR_FIELDS = Object.freeze(["id","entity_type","status","version","scope","provenance","visibility","refs","name","description","gm_notes","art","width","height"]);
export const DECOR_SIZE_MAX = 12;
export function validateDecoration(def){
  if(!def || typeof def!=="object" || !DECOR_ID.test(def.id||"") || def.entity_type!=="Decoration" || !Array.isArray(def.refs) || !Array.isArray(def.provenance?.sources)) throw Error("Decoration needs a FAC-DECOR-* id, entity_type Decoration and shared metadata.");
  const extra=Object.keys(def).filter(k=>!DECOR_FIELDS.includes(k));
  if(extra.length)throw Error(`A decoration has no ${extra.join(", ")}: it is cosmetic and has no stages, upkeep, hirelings, slots, placement rules or links.`);
  safeText(def.name,"decoration name");
  optionalText(def.description,"Description",DESCRIPTION_MAX);optionalText(def.gm_notes,"GM notes",GM_NOTES_MAX);
  if(def.visibility!=="player") throw Error("Only player-visible decoration definitions can be stored. Do not import GM secrets.");
  if(!['draft','approved','proposed'].includes(def.status)||typeof def.version!=='string'||!def.version||!['generic_rules','setting_adapter'].includes(def.scope))throw Error("Invalid definition status, version or scope.");
  for(const r of def.refs){if(!r||typeof r.relation!=='string'||!r.relation||typeof r.target_id!=='string'||!(/^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/).test(r.target_id)||!['required','optional'].includes(r.mode))throw Error("Invalid typed decoration reference.");}
  if(def.art!==undefined){if(typeof def.art!=="string")throw Error("Image must be text.");validateAsset(def.art);}
  for(const k of ["width","height"])if(def[k]!==undefined)integer(def[k],k==="width"?"Width":"Height",1,DECOR_SIZE_MAX);
  return true;
}
/** Validate a Facility or a Decoration record by its entity_type. */
export function validateAnyDefinition(def){return def?.entity_type==="Decoration"?validateDecoration(def):validateDefinition(def);}
const kindOf=def=>def?.entity_type==="Decoration"?"decoration":"facility";
const label=def=>kindOf(def)==="decoration"?"Decoration":"Facility";
/** What a facility/decoration import would do, without writing. Existing ids are always kept (HQ import never updates). */
export function planFacilityImport(payload,knownIds=new Set()){
 const defs=Array.isArray(payload)?payload:payload?.records;
 if(!Array.isArray(defs)||defs.length<1||defs.length>200)return {errors:['Expected a JSON array of 1–200 facility or decoration definitions (or an object with records[]).'],rows:[]};
 const errors=[],rows=[],seen=new Set();
 defs.forEach((def,i)=>{
  try{validateAnyDefinition(def);}catch(e){errors.push(`${label(def)} ${i+1}${def?.name?` (${def.name})`:''}: ${e.message}`);return;}
  if(seen.has(def.id)){errors.push(`${label(def)} ${i+1}${def.name?` (${def.name})`:''}: appears more than once in the file.`);return;}
  seen.add(def.id);
  const exists=knownIds.has(def.id);
  rows.push({id:def.id,name:def.name,kind:kindOf(def),action:exists?'skip':'new',reason:exists?'Already in the catalog; kept as is.':'',definition:def});
 });
 return {errors,rows};
}
/** "Build 300 gp, 21 days" for a stage's informational cost; later stages read "Upgrade ...". Empty when the stage has no cost. */
export function costText(stage,index=0){
 const c=stage?.cost;if(!c||typeof c!=="object")return "";
 const days=Number(c.days)||0;
 return `${index===0?"Build":"Upgrade"} ${Number(c.gp)||0} gp, ${days} ${days===1?"day":"days"}${c.upkeep_gp>0?`, upkeep ${c.upkeep_gp} gp`:""}`;
}
/** Key-order-independent JSON, so "the same definition" does not depend on how a file orders its fields. */
const canon=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const TOP_LEVEL_LABELS=[["name","name"],["category","category"],["placements","placements"],["description","description"],["gm_notes","GM notes"],["status","status"],["version","version"],["scope","scope"],["refs","links"],["provenance","sources"]];
/** Plain-language list of what differs between two definitions of one facility (for the update preview). */
export function describeDefinitionChanges(old,def){
 const out=TOP_LEVEL_LABELS.filter(([k])=>canon(old[k]??null)!==canon(def[k]??null)).map(([,label])=>label);
 const oldStages=new Map((old.stages??[]).map(t=>[t.key,t])),newStages=new Map((def.stages??[]).map(t=>[t.key,t]));
 const added=[...newStages.keys()].filter(k=>!oldStages.has(k)).length,removed=[...oldStages.keys()].filter(k=>!newStages.has(k)).length;
 if(added)out.push(`${added} stage${added===1?"":"s"} added`);
 if(removed)out.push(`${removed} stage${removed===1?"":"s"} removed`);
 const aspects=new Set();
 for(const [key,t] of newStages){const o=oldStages.get(key);if(!o)continue;
  if(o.width!==t.width||o.height!==t.height)aspects.add("size");
  if(o.staffing_slots!==t.staffing_slots)aspects.add("staffing");
  if(canon(o.benefits??[])!==canon(t.benefits??[]))aspects.add("benefits");
  if(canon(o.cost??null)!==canon(t.cost??null))aspects.add("cost");
  if((o.art||"")!==(t.art||""))aspects.add("art");
  if((o.label??"")!==(t.label??""))aspects.add("stage names");}
 if(aspects.size)out.push(`stages: ${[...aspects].join(", ")}`);
 if(canon([...oldStages.keys()].filter(k=>newStages.has(k)))!==canon([...newStages.keys()].filter(k=>oldStages.has(k))))out.push("stage order");
 return out;
}
const DECOR_LABELS=[["name","name"],["description","description"],["gm_notes","GM notes"],["art","image"],["width","size"],["height","size"],["status","status"],["version","version"],["scope","scope"],["refs","links"],["provenance","sources"]];
/** What differs between two versions of one decoration, for the update preview. A new size applies to copies placed from then on. */
export function describeDecorationChanges(old,def){return [...new Set(DECOR_LABELS.filter(([k])=>canon(old[k]??null)!==canon(def[k]??null)).map(([,l])=>l))];}
const stageName=(def,key)=>def.stages.find(t=>t.key===key)?.label||key;
/** Why replacing `old` with `def` would damage the world (empty list = safe). Reads `work`, writes nothing. */
function definitionUpdateProblems(work,old,def){
 const problems=[],copies=work.inventory.filter(c=>c.facility_ref===def.id),st=site(work);
 const installed=new Set((st?.installations??[]).map(i=>i.key));
 const newKeys=new Set(def.stages.map(t=>t.key));
 const goneKeys=[...new Set(copies.filter(c=>!newKeys.has(c.stage_key)).map(c=>c.stage_key))];
 for(const key of goneKeys){const at=copies.filter(c=>c.stage_key===key),inst=at.filter(c=>installed.has(c.key)).length;
  problems.push(`Removes stage "${stageName(old,key)}", which ${at.length} ${at.length===1?"copy is":"copies are"} at (${inst} installed). Keep that stage key in the file.`);}
 if(!st)return problems;
 const mine=st.installations.filter(i=>i.facility_ref===def.id);
 const next=new Map();
 for(const ins of mine){
  const copy=copies.find(c=>c.key===ins.key),stage=def.stages.find(t=>t.key===copy?.stage_key);if(!stage)continue; // refused above
  const room=st.rooms.find(r=>r.key===ins.room_key),where=ins.room_key==="common"?"in the shared Guildhall":"in a personal room";
  if(room&&!def.placements.includes(room.kind))problems.push(`An installed copy ${where} would no longer be allowed there (placements: ${def.placements.join(", ")}).`);
  next.set(ins.key,getPlacement(stage,ins.placement.x,ins.placement.y,ins.placement.rotation));
  const slots=st.staffing_slots.filter(x=>x.installation_key===ins.key);
  if(slots.slice(stage.staffing_slots).some(x=>x.occupant_hireling_ref))problems.push(`An installed copy ${where} has hirelings stationed beyond the new staffing capacity of ${stage.staffing_slots}.`);
 }
 for(const ins of mine){
  const p=next.get(ins.key);if(!p)continue;
  const where=ins.room_key==="common"?"in the shared Guildhall":"in a personal room";
  const dims=ins.room_key==="common"?work.config.bounds:work.personal_layouts?.[ins.room_key]?.bounds;
  if(!dims||p.x+p.width>dims.width||p.y+p.height>dims.height){problems.push(`An installed copy ${where} would no longer fit the room at its new size (${p.width}×${p.height}).`);continue;}
  if(st.installations.some(o=>o.key!==ins.key&&o.room_key===ins.room_key&&collision(p,next.get(o.key)??o.placement)))problems.push(`An installed copy ${where} would overlap another piece at its new size (${p.width}×${p.height}).`);
 }
 return [...new Set(problems)];
}
/** Replace the definition in `work` (already checked) and refit installed copies: same x/y/rotation, new footprint and staffing slots. */
function applyDefinitionUpdate(work,def){
 const idx=work.catalog.findIndex(d=>d.id===def.id);work.catalog[idx]=clone(def);
 const st=site(work);if(!st)return;
 for(const ins of st.installations.filter(i=>i.facility_ref===def.id)){
  const copy=work.inventory.find(c=>c.key===ins.key),stage=def.stages.find(t=>t.key===copy.stage_key);
  const p=getPlacement(stage,ins.placement.x,ins.placement.y,ins.placement.rotation);
  const slotsBefore=st.staffing_slots.filter(x=>x.installation_key===ins.key).length;
  const moved=p.width!==ins.placement.width||p.height!==ins.placement.height;
  ins.placement=p;ensureInstallationSlots(work,ins.key,stage.staffing_slots);
  if(moved||slotsBefore!==stage.staffing_slots){if(ins.room_key==="common")st.shared_revision++;else st.rooms.find(r=>r.key===ins.room_key).revision++;}
 }
}
/**
 * What "Update definitions from a file" would do (0.19.0), without writing. For facility ids already in the catalog the whole
 * definition is replaced; acquired copies, installations, unlocks and staffing stay (stages are matched by `key`). Rows:
 * new | updated | unchanged | refused (with reasons). A refused facility is left exactly as it is; the rest still apply.
 * Rows are evaluated in file order against a working copy, so two updates that would collide are caught. `next` is that copy.
 */
export function planFacilityUpdate(payload,state){
 const defs=Array.isArray(payload)?payload:payload?.records;
 if(!Array.isArray(defs)||defs.length<1||defs.length>200)return {errors:['Expected a JSON array of 1–200 facility or decoration definitions (or an object with records[]).'],rows:[],counts:{new:0,updated:0,unchanged:0,refused:0},next:null};
 const errors=[],rows=[],seen=new Set(),work=clone(state);migrateDecorations(work);
 defs.forEach((def,i)=>{
  try{validateAnyDefinition(def);}catch(e){errors.push(`${label(def)} ${i+1}${def?.name?` (${def.name})`:''}: ${e.message}`);return;}
  if(seen.has(def.id)){errors.push(`${label(def)} ${i+1}${def.name?` (${def.name})`:''}: appears more than once in the file.`);return;}
  seen.add(def.id);
  const kind=kindOf(def),list=kind==="decoration"?work.decor_catalog:work.catalog,other=kind==="decoration"?work.catalog:work.decor_catalog;
  const old=list.find(d=>d.id===def.id),base={id:def.id,name:def.name,kind};
  if(other.some(d=>d.id===def.id)){rows.push({...base,name:other.find(d=>d.id===def.id).name,action:'refused',reasons:[`The id is already used by a ${kind==="decoration"?"facility":"decoration"}; a record cannot change type.`],changes:[],definition:def});return;}
  if(!old){list.push(clone(def));rows.push({...base,action:'new',reasons:[],changes:[],definition:def});return;}
  if(canon(old)===canon(def)){rows.push({...base,name:old.name,action:'unchanged',reasons:[],changes:[],definition:def});return;}
  if(kind==="decoration"){const idx=list.findIndex(d=>d.id===def.id);rows.push({...base,action:'updated',reasons:[],changes:describeDecorationChanges(old,def),definition:def});list[idx]=clone(def);return;}
  const reasons=definitionUpdateProblems(work,old,def);
  if(reasons.length){rows.push({...base,action:'refused',reasons,changes:describeDefinitionChanges(old,def),definition:def});return;}
  const changes=describeDefinitionChanges(old,def);applyDefinitionUpdate(work,def);
  rows.push({...base,action:'updated',reasons:[],changes,definition:def});
 });
 const counts={new:0,updated:0,unchanged:0,refused:0};for(const r of rows)counts[r.action]++;
 return {errors,rows,counts,next:work};
}
/** What removing a personal room would affect (GM confirmation text): installed facilities, stationed hirelings, placed decorations. */
export function roomRemovalSummary(s,roomKey){
 const st=site(s),room=st?.rooms.find(r=>r.key===roomKey);if(!room)return null;
 const keys=new Set(st.installations.filter(i=>i.room_key===roomKey).map(i=>i.key));
 return {kind:room.kind,owner_user_id:room.owner_user_id,facilities:keys.size,
  hirelings:st.staffing_slots.filter(x=>keys.has(x.installation_key)&&x.occupant_hireling_ref).length,
  decorations:decorationsIn(s,roomKey).length};
}
/** UI placement aid (0.13.0, keyboard Place): the first top-left cell, row by row, where a width×height piece fits the room
 * without overlapping another installed piece; null when none fits. It writes nothing: install still enforces every rule. */
export function freeSpot(s,roomKey,width,height){
 const st=site(s);const dims=roomKey==='common'?s.config.bounds:s.personal_layouts?.[roomKey]?.bounds;if(!st||!dims)return null;
 const others=st.installations.filter(i=>i.room_key===roomKey).map(i=>i.placement);
 for(let y=0;y+height<=dims.height;y++)for(let x=0;x+width<=dims.width;x++){const c={x,y,width,height};if(!others.some(o=>collision(c,o)))return {x,y};}
 return null;
}
/** UI placement aid for decorations: the first top-left cell where a width×height decoration overlaps nothing, else the room's corner
 * (decorations may overlap). null only when it is larger than the room. Writes nothing: placing still enforces the room bounds. */
export function freeDecorSpot(s,roomKey,width,height){
 const dims=roomKey==='common'?s.config.bounds:s.personal_layouts?.[roomKey]?.bounds;if(!dims||width>dims.width||height>dims.height)return null;
 const others=[...(site(s)?.installations??[]).filter(i=>i.room_key===roomKey).map(i=>i.placement),...decorationsIn(s,roomKey)];
 for(let y=0;y+height<=dims.height;y++)for(let x=0;x+width<=dims.width;x++){const c={x,y,width,height};if(!others.some(o=>collision(c,o)))return {x,y};}
 return {x:0,y:0};
}
/** Why a facility is unlocked (0.20.0): {manual, now: ranks (<= current) whose list names it, later: higher ranks whose list names it}. */
export function unlockSources(s,ref){
 const level=s.core?.guild_state?.rank??1,ranks=(s.config?.rank_rules??[]).filter(r=>(r.unlock_refs??[]).includes(ref)).map(r=>r.rank);
 return {manual:(s.config?.manual_unlock_refs??[]).includes(ref),now:ranks.filter(r=>r<=level),later:ranks.filter(r=>r>level)};
}
/** Owned copies of a facility or decoration with where each one is: [{key, room_key|null, room_kind|null, owner_user_id|null, staffed}], not placed first. */
export function facilityCopies(s,ref){
 const st=site(s),isDecor=isDecorationRef(s,ref);
 const where=(key,roomKey)=>{const room=roomKey&&st?.rooms.find(r=>r.key===roomKey);return {room_key:roomKey??null,room_kind:roomKey?(room?.kind??'shared'):null,owner_user_id:room?.owner_user_id??null};};
 const rows=isDecor
  ?(s.decor_inventory??[]).filter(c=>c.decoration_ref===ref).map(c=>({key:c.key,stage_key:null,...where(c.key,placedDecoration(s,c.key)?.room_key),staffed:0}))
  :(s.inventory??[]).filter(c=>c.facility_ref===ref).map(c=>{const ins=st?.installations.find(i=>i.key===c.key);
   return {key:c.key,stage_key:c.stage_key,...where(c.key,ins?.room_key),staffed:ins?st.staffing_slots.filter(x=>x.installation_key===c.key&&x.occupant_hireling_ref).length:0};});
 return rows.sort((a,b)=>(a.room_key?1:0)-(b.room_key?1:0)||a.key.localeCompare(b.key));
}
export const activeLock = (s, now=Date.now()) => s.editor_lease && s.editor_lease.until>now ? s.editor_lease : null;
function requireGM(actor){if(!actor?.isGM)throw Error("GM authorization required.");}
function allowedToEdit(actor,s,roomKey,now){
 const room=site(s).rooms.find(r=>r.key===roomKey);if(!room)throw Error("Unknown room.");
 if(room.kind==='personal'){if(!actor?.isGM && room.owner_user_id!==actor?.id)throw Error("Only the room owner or GM may edit this room.");}
 else {const lock=activeLock(s,now);if(!lock || lock.user_id!==actor?.id)throw Error("Acquire the shared editor lock first.");}
 return room;
}
function ensureFit(s,roomKey,candidate,skipKey){
 const st=site(s);const isShared=roomKey==='common';const dims=isShared?s.config.bounds:s.personal_layouts[roomKey]?.bounds;
 if(!dims)throw Error("Room has no canvas.");
 if(candidate.x+candidate.width>dims.width || candidate.y+candidate.height>dims.height)throw Error("Piece exceeds canvas bounds.");
 for(const item of st.installations){if(item.key===skipKey || item.room_key!==roomKey)continue;if(collision(candidate,item.placement))throw Error("Building pieces cannot overlap.");}
}
const roomDims=(s,roomKey)=>roomKey==='common'?s.config.bounds:s.personal_layouts?.[roomKey]?.bounds;
function ensureInBounds(s,roomKey,piece){
 const dims=roomDims(s,roomKey);if(!dims)throw Error("Room has no canvas.");
 if(piece.x+piece.width>dims.width||piece.y+piece.height>dims.height)throw Error("Decoration is outside room bounds.");
}
function updateUnlocks(s){
 const level=s.core.guild_state.rank;
 const unlocked=new Set(s.config.manual_unlock_refs);
 for(const rule of s.config.rank_rules)if(rule.rank<=level)for(const id of rule.unlock_refs)unlocked.add(id);
 s.core.guild_state.unlocked_facility_refs=[...unlocked].sort();
 const rule=rankConfig(s);s.core.guild_state.shared_defaults={orders_per_downtime:rule.orders_per_downtime,shared_facility_slots:rule.shared_facility_slots};
}
function ensureCurrentUnlocked(s,ref){if(!s.core.guild_state.unlocked_facility_refs.includes(ref))throw Error("Facility is locked. GM must unlock it first.");}
/** FNV-1a, 8 hex digits: a stable id suffix for art that predates decoration objects. */
const hash8=text=>{let h=0x811c9dc5;for(const ch of String(text)){h^=ch.codePointAt(0);h=Math.imul(h,0x01000193)>>>0;}return h.toString(16).toUpperCase().padStart(8,"0");};
const artName=url=>{const base=decodeURIComponent(String(url).split(/[?#]/)[0].split("/").pop()||"").replace(/\.[a-z0-9]+$/i,"").replace(/[-_]+/g," ").trim();return base?base.replace(/^./,c=>c.toUpperCase()):"Decoration";};
/**
 * Decoration objects migration (0.21.0). Mutates `s` and returns true when it changed anything. Safe to run on every load and operation:
 * a second run finds nothing to do. It moves existing WORLD STATE only, it never reads content text:
 *  - catalog facilities in category "Decoration" become decoration objects with the same id (their unlock stays: unlocks are keyed by id);
 *    their acquired copies move to decor_inventory under the same copy key and their installations become placed decorations at the
 *    same position, size and rotation (the room's revision is bumped); no staffing slots exist for them;
 *  - the former art library (config.decoration_art) becomes decoration objects (FAC-DECOR-ART-<hash of the path>), unlocked, and each
 *    piece of art placed in a personal room becomes a copy placed at the same spot;
 *  - missing decor_* lists are created.
 */
export function migrateDecorations(s){
 let changed=false;
 for(const k of ["decor_catalog","decor_inventory","decor_placed"])if(!Array.isArray(s[k])){s[k]=[];changed=true;}
 const st=site(s),bump=roomKey=>{if(!st)return;if(roomKey==="common")st.shared_revision++;else{const r=st.rooms.find(x=>x.key===roomKey);if(r)r.revision++;}};
 for(const def of [...(s.catalog??[])].filter(d=>String(d?.category??"").trim().toLowerCase()==="decoration")){
  const stage=def.stages?.[0]??{};
  if(!s.decor_catalog.some(d=>d.id===def.id)){
   const dec={id:def.id,entity_type:"Decoration",status:def.status,version:def.version,scope:def.scope,provenance:clone(def.provenance??{sources:[]}),visibility:"player",refs:clone(def.refs??[]),name:def.name};
   if(def.description)dec.description=def.description;if(def.gm_notes)dec.gm_notes=def.gm_notes;
   if(stage.art)dec.art=stage.art;if(Number.isInteger(stage.width))dec.width=Math.min(stage.width,DECOR_SIZE_MAX);if(Number.isInteger(stage.height))dec.height=Math.min(stage.height,DECOR_SIZE_MAX);
   s.decor_catalog.push(dec);
  }
  for(const copy of (s.inventory??[]).filter(c=>c.facility_ref===def.id)){
   if(!s.decor_inventory.some(c=>c.key===copy.key))s.decor_inventory.push({key:copy.key,decoration_ref:def.id});
   const ins=st?.installations.find(i=>i.key===copy.key);
   if(ins&&!placedDecoration(s,copy.key)){const p=ins.placement;s.decor_placed.push({key:copy.key,decoration_ref:def.id,room_key:ins.room_key,x:p.x,y:p.y,width:p.width,height:p.height,rotation:p.rotation});}
   if(ins){st.installations=st.installations.filter(i=>i.key!==copy.key);st.staffing_slots=st.staffing_slots.filter(x=>x.installation_key!==copy.key);bump(ins.room_key);}
  }
  s.inventory=(s.inventory??[]).filter(c=>c.facility_ref!==def.id);
  s.catalog=s.catalog.filter(d=>d.id!==def.id);changed=true;
 }
 const legacy=new Map(); // art path -> decoration id
 const artDef=url=>{
  if(legacy.has(url))return legacy.get(url);
  const id=`FAC-DECOR-ART-${hash8(url)}`;legacy.set(url,id);
  if(!s.decor_catalog.some(d=>d.id===id)){
   s.decor_catalog.push({id,entity_type:"Decoration",status:"draft",version:"0.1.0",scope:"generic_rules",provenance:{sources:["Headquarters decoration art library, converted to a decoration object (0.21.1)"]},visibility:"player",refs:[],name:artName(url),art:url,width:2,height:2});
   s.config.manual_unlock_refs ||= [];if(!s.config.manual_unlock_refs.includes(id))s.config.manual_unlock_refs.push(id);
  }
  return id;
 };
 for(const url of s.config?.decoration_art??[])artDef(url);
 if(s.config&&Object.hasOwn(s.config,"decoration_art")){delete s.config.decoration_art;changed=true;}
 for(const [roomKey,layout] of Object.entries(s.personal_layouts??{})){
  if(!layout||!Object.hasOwn(layout,"decorations"))continue;
  const hadPieces=(layout.decorations??[]).length>0;
  for(const d of layout.decorations??[]){
   if(!d?.art||(s.decor_inventory.some(c=>c.key===d.key)))continue;
   const ref=artDef(d.art);
   s.decor_inventory.push({key:d.key,decoration_ref:ref});
   s.decor_placed.push({key:d.key,decoration_ref:ref,room_key:roomKey,x:d.x,y:d.y,width:d.width,height:d.height,rotation:d.rotation??0});
  }
  delete layout.decorations;if(hadPieces)bump(roomKey);changed=true;
 }
 if(changed&&s.core)updateUnlocks(s);
 return changed;
}
export function applyOperation(prior,actor,op,payload={},now=Date.now()){
 let s=clone(prior || emptyState());if(s.format!==FORMAT)throw Error("Unrecognized Headquarters state format; no migration attempted.");
 migrateDecorations(s);
 ensurePersonnel(s); // Additive migration from existing v0.4.0 state. Never reset facilities/rooms.
 const gm=!!actor?.isGM;
 if(op==="activate"){
  requireGM(actor);if(s.active)throw Error("Guildhall already active. Existing state preserved.");
  if(!HQ_ID.test(payload.hq_ref||"")||!LOC_ID.test(payload.location_ref||""))throw Error("Choose a Guildhall record and a Location from the lists.");
  let campaign_key=safeText(payload.campaign_key,"campaign key"),guild_key=safeText(payload.guild_key,"guild key",40);
  if(!COPY_KEY.test(guild_key))throw Error("Guild key must be lowercase letters, digits, underscores or hyphens.");
  s.active=true;s.core={guild_state:{campaign_key,guild_key,rank:1,shared_defaults:{},unlocked_facility_refs:[]},headquarters_states:[{hq_ref:payload.hq_ref,location_ref:payload.location_ref,shared_revision:0,rooms:[{key:"common",kind:"shared",owner_user_id:null,revision:0}],installations:[],staffing_slots:[]}]};updateUnlocks(s);
 }else if(op==="import_definitions"){
  // Facility definitions are library data, not campaign state: allowed before the Guildhall is activated.
  requireGM(actor);const defs=payload.definitions;if(!Array.isArray(defs)||defs.length<1||defs.length>200)throw Error("Import a JSON array of 1–200 facility or decoration definitions.");
  const known=new Set([...facilities(s).keys(),...decorations(s).keys()]);const seen=new Set();for(const def of defs){validateAnyDefinition(def);if(known.has(def.id)||seen.has(def.id))throw Error(`${def.entity_type==="Decoration"?"Decoration":"Facility"} "${def.name||'Unnamed'}" is already in the catalog or appears twice; import cancelled.`);seen.add(def.id);}
  s.catalog.push(...clone(defs.filter(d=>d.entity_type!=="Decoration")));s.decor_catalog.push(...clone(defs.filter(d=>d.entity_type==="Decoration")));
 }else if(op==="update_definitions"){
  // 0.19.0: replace the definition of facility ids already in the catalog (stages matched by key); copies, installations, unlocks and staffing are kept.
  // Library data, so it works before activation. Refused rows are skipped and the rest apply; an update that changes nothing writes nothing.
  requireGM(actor);const defs=payload.definitions;if(!Array.isArray(defs)||defs.length<1||defs.length>200)throw Error("Update from a JSON array of 1–200 facility definitions.");
  const plan=planFacilityUpdate(defs,s);if(plan.errors.length)throw Error(`Update blocked: ${plan.errors[0]}`);
  if(!plan.counts.new&&!plan.counts.updated)return s;
  s=plan.next;
 }else{
  if(!s.active)throw Error("GM must activate the Guildhall first.");
  const st=site(s);
  if(op==="lock"){
   const current=activeLock(s,now);
   if(current && current.user_id!==actor.id && !gm)throw Error("Another player is editing the Guildhall.");
   s.editor_lease={user_id:actor.id,until:now+LEASE_MS};
  }else if(op==="unlock_editor"){
   const current=activeLock(s,now);if(current && current.user_id!==actor.id && !gm)throw Error("Only the editor or GM can release this lock.");s.editor_lease=null;
  }else if(op==="renew"){
   if(!activeLock(s,now)||s.editor_lease.user_id!==actor.id)throw Error("No current editing lock.");s.editor_lease.until=now+LEASE_MS;
  }else if(op==="load_demo"){
   requireGM(actor);for(const def of demoCatalog()){if(!facilities(s).has(def.id))s.catalog.push(def);}
   for(const def of demoDecorations()){if(!decorations(s).has(def.id))s.decor_catalog.push(def);}
  }else if(op==="unlock_facility"){
   requireGM(actor);if(!findDef(s,payload.facility_ref))throw Error("Unknown facility or decoration.");
   if(!s.config.manual_unlock_refs.includes(payload.facility_ref))s.config.manual_unlock_refs.push(payload.facility_ref);
   updateUnlocks(s);
  }else if(op==="lock_facility"){
   // 0.20.0: take an unlock back. Refused while any copy is owned. Rank unlocks are not overridden: a facility that the current guild rank
   // unlocks stays unlocked (change the rank table or the rank); a manual unlock that a higher rank also names unlocks again at that rank.
   requireGM(actor);const ref=payload.facility_ref,def=findDef(s,ref);if(!def)throw Error("Unknown facility or decoration.");
   const src=unlockSources(s,ref),copies=facilityCopies(s,ref).length;
   if(copies)throw Error(`${def.name} has ${copies===1?'1 copy':`${copies} copies`} owned. Remove ${copies===1?'it':'them'} first (Remove copy…), then lock it again.`);
   if(src.now.length)throw Error(`${def.name} is unlocked by Guild Rank ${src.now[0]}, so it cannot be locked at rank ${s.core.guild_state.rank}. Lower the guild rank or take it off that rank's unlock list in GM Setup.`);
   if(!src.manual)return s; // already locked: nothing to do
   s.config.manual_unlock_refs=s.config.manual_unlock_refs.filter(x=>x!==ref);updateUnlocks(s);
  }else if(op==="remove_copy"){
   // 0.20.0: remove one owned copy. An installed copy is taken out of its room like Uninstall (its staffing slots go, stationed hirelings are
   // unassigned and stay on the roster, room/shared revision bumps). The definition, the unlock and other copies are untouched.
   requireGM(actor);const key=safeText(payload.key,"copy key",64);
   const dcopy=(s.decor_inventory??[]).find(x=>x.key===key);
   if(dcopy){ // a decoration copy: a placed one leaves its room (the room's revision changes); the definition, the unlock and other copies stay
    const placed=placedDecoration(s,key);
    if(placed){s.decor_placed=s.decor_placed.filter(x=>x.key!==key);if(placed.room_key==='common')st.shared_revision++;else{const room=st.rooms.find(r=>r.key===placed.room_key);if(room)room.revision++;}}
    s.decor_inventory=s.decor_inventory.filter(x=>x.key!==key);
   }else{
    const record=s.inventory.find(x=>x.key===key);if(!record)return s; // already gone: nothing to do
    const found=st.installations.find(i=>i.key===key);
    if(found){
     st.installations=st.installations.filter(x=>x.key!==key);st.staffing_slots=st.staffing_slots.filter(x=>x.installation_key!==key);
     const room=st.rooms.find(r=>r.key===found.room_key);if(room?.kind==='personal')room.revision++;else st.shared_revision++;
    }
    s.inventory=s.inventory.filter(x=>x.key!==key);
   }
  }else if(op==="acquire"){
   requireGM(actor);ensureCurrentUnlocked(s,payload.facility_ref);
   if(!findDef(s,payload.facility_ref))throw Error("Unknown facility or decoration.");
   const key=safeText(payload.key,"instance key",64);if(!COPY_KEY.test(key)||s.inventory.some(x=>x.key===key)||s.decor_inventory.some(x=>x.key===key))throw Error("Invalid or duplicate copy key.");
   if(isDecorationRef(s,payload.facility_ref))s.decor_inventory.push({key,decoration_ref:payload.facility_ref});
   else s.inventory.push({key,facility_ref:payload.facility_ref,stage_key:facilities(s).get(payload.facility_ref).stages[0].key});
  }else if(op==="install"){
   const roomKey=payload.room_key||"common";const room0=allowedToEdit(actor,s,roomKey,now);
   const dcopy=s.decor_inventory.find(x=>x.key===payload.key);
   if(dcopy){ // a decoration copy: cosmetic, no slots, may overlap other decorations and facilities; shared and personal rooms alike
    if(placedDecoration(s,dcopy.key))throw Error("Decoration is already placed.");
    ensureCurrentUnlocked(s,dcopy.decoration_ref);
    const def=decorations(s).get(dcopy.decoration_ref);if(!def)throw Error("A decoration definition is missing from the catalog.");
    const rec={key:dcopy.key,decoration_ref:def.id,room_key:roomKey,x:integer(payload.x,"X coordinate"),y:integer(payload.y,"Y coordinate"),width:def.width??1,height:def.height??1,rotation:0};
    ensureInBounds(s,roomKey,rec);s.decor_placed.push(rec);
    if(room0.kind==='shared')st.shared_revision++;else room0.revision++;
    s.state_revision++;return s;
   }
   const record=s.inventory.find(x=>x.key===payload.key);if(!record)throw Error("Facility copy not acquired.");
   if(st.installations.some(i=>i.key===record.key))throw Error("Facility copy is already installed.");
   ensureCurrentUnlocked(s,record.facility_ref);
   const {def,stage}=stageFor(s,record);const room=st.rooms.find(x=>x.key===roomKey);
   if(!def.placements.includes(room.kind))throw Error("Facility cannot be installed in this room type.");
   const capacity=roomKey==="common"?rankConfig(s).shared_facility_slots:1;
   if(slotsUsed(s,roomKey)>=capacity)throw Error("No facility slots available in this room.");
   const placement=getPlacement(stage,payload.x,payload.y,0);ensureFit(s,roomKey,placement);
   st.installations.push({key:record.key,facility_ref:record.facility_ref,room_key:roomKey,placement});
   ensureInstallationSlots(s,record.key,stage.staffing_slots);
   if(room.kind==='shared')st.shared_revision++;else room.revision++;
  }else if((op==="move"||op==="rotate"||op==="uninstall")&&placedDecoration(s,payload.key)){
   // A placed decoration. Move and rotate keep it inside the room; rotating swaps its width and height. Decorations may overlap anything.
   const d=placedDecoration(s,payload.key),room=allowedToEdit(actor,s,d.room_key,now);
   if(op==="uninstall")s.decor_placed=s.decor_placed.filter(x=>x.key!==d.key);
   else{const next={...d};
    if(op==="move"){next.x=integer(payload.x,"X coordinate");next.y=integer(payload.y,"Y coordinate");}
    else{next.rotation=(d.rotation+90)%360;next.width=d.height;next.height=d.width;}
    ensureInBounds(s,d.room_key,next);Object.assign(d,next);}
   if(room.kind==='shared')st.shared_revision++;else room.revision++;
  }else if(op==="move" || op==="rotate"){
   const record=st.installations.find(i=>i.key===payload.key);if(!record)throw Error("Not installed.");
   allowedToEdit(actor,s,record.room_key,now);
   const instance=s.inventory.find(x=>x.key===record.key);const {stage}=stageFor(s,instance);
   const next=getPlacement(stage,op==='move'?payload.x:record.placement.x,op==='move'?payload.y:record.placement.y,op==='rotate'?((record.placement.rotation+90)%360):record.placement.rotation);
   ensureFit(s,record.room_key,next,record.key);record.placement=next;
   if(record.room_key==='common')st.shared_revision++;else st.rooms.find(r=>r.key===record.room_key).revision++;
  }else if(op==="uninstall"){
   const found=st.installations.find(i=>i.key===payload.key);if(!found)throw Error("Facility is not installed.");allowedToEdit(actor,s,found.room_key,now);
   const assigned=st.staffing_slots.filter(x=>x.installation_key===found.key&&x.occupant_hireling_ref);
   if(assigned.length&&!payload.confirm_staff)throw Error("Facility has staff; confirm unassignment before uninstalling.");
   st.installations=st.installations.filter(x=>x.key!==found.key);st.staffing_slots=st.staffing_slots.filter(x=>x.installation_key!==found.key);
   if(found.room_key==='common')st.shared_revision++;else st.rooms.find(r=>r.key===found.room_key).revision++;
  }else if(op==="upgrade"){
   requireGM(actor);const record=st.installations.find(i=>i.key===payload.key);const instance=s.inventory.find(i=>i.key===payload.key);
   if(!instance)throw Error("Unknown facility copy.");const def=facilities(s).get(instance.facility_ref);const stage=def.stages.find(x=>x.key===payload.stage_key);if(!stage)throw Error("Unknown upgrade stage.");
   if(record){const placement=getPlacement(stage,record.placement.x,record.placement.y,record.placement.rotation);ensureFit(s,record.room_key,placement,record.key);
    const staffed=st.staffing_slots.filter(x=>x.installation_key===record.key&&x.occupant_hireling_ref).length;
    if(staffed>stage.staffing_slots)throw Error("Transfer staff before reducing staffing capacity.");record.placement=placement;
    ensureInstallationSlots(s,record.key,stage.staffing_slots);
    if(record.room_key==='common')st.shared_revision++;else st.rooms.find(r=>r.key===record.room_key).revision++;
   }instance.stage_key=stage.key;
  }else if(op==="register_hireling"){
   requireGM(actor);registerHireling(s,payload.hireling_ref);
  }else if(op==="set_working"){
   requireGM(actor);setHirelingWorking(s,payload.hireling_ref,payload.working);
  }else if(op==="depart_hireling"){
   requireGM(actor);
   if(payload.confirm!==true)throw Error('Permanent departure requires explicit GM confirmation.');
   departHireling(s,payload.hireling_ref,payload.status,{gmId:actor.id,at:now});
  }else if(op==="assign_staff"){
   requireGM(actor);
   const installation=st.installations.find(x=>x.key===payload.installation_key);
   if(!installation)throw Error('Staffing requires an installed facility.');
   const instance=s.inventory.find(x=>x.key===installation.key);
   const {stage}=stageFor(s,instance);
   assignHireling(s,payload.hireling_ref,installation.key,stage.staffing_slots);
  }else if(op==="unassign_staff"){
   requireGM(actor);unassignHireling(s,payload.hireling_ref);
  }else if(op==="save_config"){
   requireGM(actor);const width=integer(payload.width,"Canvas width",4,100),height=integer(payload.height,"Canvas height",4,100);
   for(const ins of st.installations.filter(x=>x.room_key==='common')){if(ins.placement.x+ins.placement.width>width||ins.placement.y+ins.placement.height>height)throw Error("Move out-of-bounds pieces before shrinking the canvas.");}
   for(const d of decorationsIn(s,"common")){if(d.x+d.width>width||d.y+d.height>height)throw Error("Move out-of-bounds pieces before shrinking the canvas.");}
   s.config.bounds={width,height};s.config.name=safeText(payload.name,"Guildhall name",90);s.config.background=validateAsset(payload.background||"");
   const fit=payload.background_fit ?? s.config.background_fit ?? 'contain';
   if(!['contain','cover','stretch'].includes(fit))throw Error('Background fit must be Contain, Cover, or Stretch.');
   s.config.background_fit=fit;
   s.config.background_x=integer(payload.background_x ?? s.config.background_x ?? 50,'Background horizontal position',0,100);
   s.config.background_y=integer(payload.background_y ?? s.config.background_y ?? 50,'Background vertical position',0,100);
   s.config.background_opacity=integer(payload.background_opacity ?? s.config.background_opacity ?? 100,'Background opacity',0,100);
  }else if(op==="set_rank_table"){
   requireGM(actor);if(!Array.isArray(payload.rules)||payload.rules.length!==5)throw Error("Specify exactly five Guild Ranks.");
   s.config.rank_rules=payload.rules.map((x,i)=>({rank:i+1,shared_facility_slots:integer(x.shared_facility_slots,"Facility slots",0,100),orders_per_downtime:integer(x.orders_per_downtime,"Orders",0,100),unlock_refs:Array.isArray(x.unlock_refs)?x.unlock_refs.filter(ref=>findDef(s,ref)):[]}));updateUnlocks(s);
  }else if(op==="set_rank"){
   requireGM(actor);s.core.guild_state.rank=integer(payload.rank,"Guild Rank",1,5);updateUnlocks(s);
  }else if(op==="add_rooms"){
   requireGM(actor);if(!Array.isArray(payload.users))throw Error("Expected a user list.");
   for(const user of payload.users){const u=safeText(user.id,"user ID",80);if(st.rooms.some(r=>r.owner_user_id===u))continue;
    const key=`room_${u.toLowerCase().replace(/[^a-z0-9_]/g,"_")}`;if(!COPY_KEY.test(key)||st.rooms.some(r=>r.key===key))throw Error("Room key conflict.");
    st.rooms.push({key,kind:"personal",owner_user_id:u,revision:0});s.personal_layouts[key]={bounds:{width:12,height:9},background:""};
   }
  }else if(op==="remove_room"){
   // 0.19.0: a personal room goes away (a player left the game). Installed facilities and placed decorations return to the acquired pool like Uninstall, stationed hirelings
   // are unassigned. The shared Guildhall, other rooms and the player's Actor are untouched.
   requireGM(actor);const room=st.rooms.find(r=>r.key===payload.room_key);
   if(!room)throw Error("Unknown room.");
   if(room.kind!=="personal"||room.key==="common")throw Error("Only a personal room can be removed; the shared Guildhall stays.");
   const gone=new Set(st.installations.filter(i=>i.room_key===room.key).map(i=>i.key));
   st.installations=st.installations.filter(i=>i.room_key!==room.key);
   st.staffing_slots=st.staffing_slots.filter(x=>x.room_key!==room.key&&!gone.has(x.installation_key));
   const goneDecor=decorationsIn(s,room.key).length;s.decor_placed=s.decor_placed.filter(d=>d.room_key!==room.key);
   st.rooms=st.rooms.filter(r=>r.key!==room.key);delete s.personal_layouts[room.key];
   if(gone.size||goneDecor)st.shared_revision++; // the copies are back in the acquired pool
  }else if(op==="set_personal_background"){
   requireGM(actor);const room=st.rooms.find(r=>r.key===payload.room_key);if(!room||room.kind!=="personal")throw Error("Not a personal room.");s.personal_layouts[room.key].background=validateAsset(payload.background||"");room.revision++;
  }else throw Error('That change is not supported.');
 }
 s.state_revision++;
 return s;
}
