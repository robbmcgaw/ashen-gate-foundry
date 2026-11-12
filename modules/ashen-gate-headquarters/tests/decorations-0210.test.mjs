// 0.21.2: decoration objects (a record type of their own), their GM flow and placement, and the one-time move from decoration
// facilities and the old art library. Logic on mocked state; the load-time wiring on mocked Foundry globals. Neither proves the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyOperation,site,facilities,decorations,validateDecoration,validateDefinition,validateAnyDefinition,planFacilityImport,planFacilityUpdate,
  migrateDecorations,facilityCopies,slotsUsed,placedDecoration,decorationsIn,unlockSources,roomRemovalSummary} from '../js/logic.mjs';
import {projectPublicState,isPublicProjectionSafe} from '../js/private-state.mjs';
import {buildStateExport} from '../js/state-export.mjs';
import {PLAYER_OPS} from '../js/player-intent-bridge.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const gm={id:'gm',isGM:true,name:'GM'},alice={id:'alice',isGM:false},bob={id:'bob',isGM:false};
const step=(s,a,op,p={},now=1000)=>applyOperation(s,a,op,p,now);
const SECRET='[TEST] GM-ONLY-DECOR-NOTE';
const dec=(id,extra={})=>({id,entity_type:'Decoration',status:'approved',version:'1.0.0',provenance:{sources:['[TEST]']},visibility:'player',refs:[],scope:'generic_rules',name:`[TEST] ${id}`,description:'A cosmetic thing.',gm_notes:SECRET,width:2,height:1,...extra});
const fac=(id,extra={})=>({id,entity_type:'Facility',status:'draft',version:'0.1.0',provenance:{sources:['[TEST]']},visibility:'player',refs:[],scope:'generic_rules',name:`[TEST] ${id}`,category:'Profession',placements:['shared','personal'],
  stages:[{key:'base',label:'Base',width:3,height:2,staffing_slots:1,art:'',benefits:[]}],...extra});
function world(){
  let s=step(emptyState(),gm,'import_definitions',{definitions:[fac('FAC-TEST-FORGE'),dec('FAC-DECOR-TEST-RUG'),dec('FAC-DECOR-TEST-LAMP',{width:1,height:1,art:'worlds/test/lamp.webp'})]});
  s=step(s,gm,'activate',{hq_ref:'HQ-TEST-001',location_ref:'LOC-TEST-001',campaign_key:'t',guild_key:'primary'});
  s=step(s,gm,'add_rooms',{users:[{id:'alice'},{id:'bob'}]});
  return s;
}
const room=(s,u)=>site(s).rooms.find(r=>r.owner_user_id===u).key;

// ---- the record ----
test('a decoration validates; stages, placements, category, upkeep, staff and links are refused',()=>{
  assert.equal(validateDecoration(dec('FAC-DECOR-TEST-RUG')),true);
  assert.equal(validateDecoration(dec('FAC-DECOR-TEST-PLAIN',{description:undefined,gm_notes:undefined,art:undefined,width:undefined,height:undefined})),true,'only the shared metadata and a name are needed');
  const bad=f=>{const d=dec('FAC-DECOR-TEST-RUG');f(d);return ()=>validateDecoration(d);};
  for(const field of ['stages','placements','category','staffing_slots','upkeep_gp','hirelings','profession_refs'])assert.throws(bad(d=>{d[field]=[]}),/no .*cosmetic/i,field);
  assert.throws(bad(d=>{d.id='FAC-TEST-RUG'}),/FAC-DECOR/);
  assert.throws(bad(d=>{d.id='DECOR-RUG'}),/FAC-DECOR/);
  assert.throws(bad(d=>{d.entity_type='Facility'}),/entity_type/);
  assert.throws(bad(d=>{d.visibility='gm'}),/player-visible/);
  assert.throws(bad(d=>{d.name=' '}),/name/);
  assert.throws(bad(d=>{d.description='x'.repeat(601)}),/Description/);
  assert.throws(bad(d=>{d.gm_notes='x'.repeat(801)}),/GM notes/);
  assert.throws(bad(d=>{d.art='<script>'}),/Artwork/);
  assert.throws(bad(d=>{d.art=5}),/Image/);
  assert.throws(bad(d=>{d.width=0}),/Width/);
  assert.throws(bad(d=>{d.height=13}),/Height/);
  assert.throws(bad(d=>{d.status='nope'}),/status/);
  assert.equal(validateAnyDefinition(dec('FAC-DECOR-TEST-RUG')),true);assert.equal(validateAnyDefinition(fac('FAC-TEST-FORGE')),true);
});
test('a facility in the Decoration category is refused: it must be a Decoration record',()=>{
  assert.throws(()=>validateDefinition(fac('FAC-DECOR-OLD',{category:'Decoration'})),/not a facility/);
  assert.throws(()=>validateDefinition(fac('FAC-DECOR-OLD',{category:' decoration '})),/not a facility/);
});
test('import plan and import_definitions take facilities and decorations in one file; ids are kept, never replaced',()=>{
  const file=[fac('FAC-TEST-FORGE'),dec('FAC-DECOR-TEST-RUG')];
  const plan=planFacilityImport(file,new Set(['FAC-TEST-FORGE']));
  assert.deepEqual(plan.errors,[]);assert.deepEqual(plan.rows.map(r=>[r.id,r.kind,r.action]),[['FAC-TEST-FORGE','facility','skip'],['FAC-DECOR-TEST-RUG','decoration','new']]);
  assert.match(planFacilityImport([dec('FAC-DECOR-TEST-RUG',{stages:[]})]).errors[0],/^Decoration 1 /);
  const s=step(emptyState(),gm,'import_definitions',{definitions:file});
  assert.deepEqual([...facilities(s).keys()],['FAC-TEST-FORGE']);assert.deepEqual([...decorations(s).keys()],['FAC-DECOR-TEST-RUG']);
  assert.throws(()=>step(s,gm,'import_definitions',{definitions:[dec('FAC-DECOR-TEST-RUG')]}),/already in the catalog/);
  assert.throws(()=>step(s,alice,'import_definitions',{definitions:[dec('FAC-DECOR-TEST-NEW')]}),/GM/);
});
test('update definitions: a decoration is replaced, copies and placements stay, a type change is refused',()=>{
  let s=world();s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});
  s=step(s,alice,'install',{room_key:room(s,'alice'),key:'decor_a',x:1,y:1});
  const next=dec('FAC-DECOR-TEST-RUG',{name:'[TEST] Better Rug',version:'1.1.0',width:3});
  const plan=planFacilityUpdate([next,dec('FAC-DECOR-TEST-NEW'),fac('FAC-DECOR-TEST-LAMP')],s);
  assert.deepEqual(plan.rows.map(r=>[r.id,r.kind,r.action]),[['FAC-DECOR-TEST-RUG','decoration','updated'],['FAC-DECOR-TEST-NEW','decoration','new'],['FAC-DECOR-TEST-LAMP','facility','refused']]);
  assert.deepEqual(plan.rows[0].changes.sort(),['name','size','version']);assert.match(plan.rows[2].reasons[0],/cannot change type/);
  const out=step(s,gm,'update_definitions',{definitions:plan.rows.filter(r=>r.action!=='refused').map(r=>r.definition)});
  assert.equal(decorations(out).get('FAC-DECOR-TEST-RUG').name,'[TEST] Better Rug');
  assert.deepEqual(out.decor_placed,s.decor_placed,'placed pieces keep their size and place');assert.equal(out.decor_inventory.length,1);
  assert.deepEqual(step(out,gm,'update_definitions',{definitions:[next,dec('FAC-DECOR-TEST-NEW')]}),out,'second run changes nothing');
});

// ---- the GM flow and placement ----
test('unlock, acquire, place, move, rotate, take down; every step is a normal state change',()=>{
  let s=world();const ar=room(s,'alice');
  assert.throws(()=>step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'}),/locked/);
  s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});
  assert.ok(s.core.guild_state.unlocked_facility_refs.includes('FAC-DECOR-TEST-RUG'));
  s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_b'});
  assert.deepEqual(s.decor_inventory,[{key:'decor_a',decoration_ref:'FAC-DECOR-TEST-RUG'},{key:'decor_b',decoration_ref:'FAC-DECOR-TEST-RUG'}]);
  assert.equal(s.inventory.length,0,'a decoration copy is not a facility copy');
  assert.throws(()=>step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'}),/duplicate copy key/);
  const rev=site(s).rooms.find(r=>r.key===ar).revision;
  s=step(s,alice,'install',{room_key:ar,key:'decor_a',x:1,y:2});
  assert.deepEqual(placedDecoration(s,'decor_a'),{key:'decor_a',decoration_ref:'FAC-DECOR-TEST-RUG',room_key:ar,x:1,y:2,width:2,height:1,rotation:0});
  assert.equal(site(s).rooms.find(r=>r.key===ar).revision,rev+1);assert.equal(site(s).installations.length,0,'not an installation: no staffing slots');
  assert.throws(()=>step(s,alice,'install',{room_key:ar,key:'decor_a',x:0,y:0}),/already placed/);
  s=step(s,alice,'move',{key:'decor_a',x:4,y:4});assert.deepEqual([placedDecoration(s,'decor_a').x,placedDecoration(s,'decor_a').y],[4,4]);
  s=step(s,alice,'rotate',{key:'decor_a'});assert.deepEqual([placedDecoration(s,'decor_a').width,placedDecoration(s,'decor_a').height,placedDecoration(s,'decor_a').rotation],[1,2,90]);
  assert.throws(()=>step(s,alice,'move',{key:'decor_a',x:12,y:0}),/outside room bounds/);
  assert.throws(()=>step(s,alice,'move',{key:'decor_a',x:0,y:-1}),/Y coordinate/);
  s=step(s,alice,'uninstall',{key:'decor_a'});assert.equal(placedDecoration(s,'decor_a'),undefined);assert.equal(s.decor_inventory.length,2,'the copy is back in the pool');
  s=step(s,alice,'install',{room_key:ar,key:'decor_a',x:0,y:0});assert.ok(placedDecoration(s,'decor_a'),'and can be placed again');
});
test('shared Guildhall: placing needs the editor lock; decorations take no slot, may overlap, and the canvas cannot shrink under them',()=>{
  let s=world();s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'unlock_facility',{facility_ref:'FAC-TEST-FORGE'});
  for(const k of ['decor_a','decor_b','decor_c'])s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:k});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-FORGE',key:'forge_a'});
  assert.throws(()=>step(s,alice,'install',{room_key:'common',key:'decor_a',x:0,y:0}),/editor lock/);
  s=step(s,alice,'lock');
  const shared=site(s).shared_revision;
  s=step(s,alice,'install',{room_key:'common',key:'decor_a',x:0,y:0});s=step(s,alice,'install',{room_key:'common',key:'decor_b',x:0,y:0});
  s=step(s,alice,'install',{room_key:'common',key:'forge_a',x:0,y:0});
  assert.equal(site(s).shared_revision,shared+3);assert.equal(decorationsIn(s,'common').length,2);assert.equal(slotsUsed(s,'common'),1,'only the forge uses a slot');
  assert.throws(()=>step(s,bob,'move',{key:'decor_a',x:3,y:3}),/editor lock/);
  assert.throws(()=>step(s,alice,'install',{room_key:'common',key:'decor_c',x:23,y:17}),/outside room bounds/);
});
test('canvas shrink checks placed decorations too',()=>{
  let s=world();s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});
  s=step(s,gm,'lock');s=step(s,gm,'install',{room_key:'common',key:'decor_a',x:20,y:10});
  assert.throws(()=>step(s,gm,'save_config',{width:10,height:10,name:'Hall',background:''}),/out-of-bounds/);
  assert.equal(step(s,gm,'save_config',{width:30,height:20,name:'Hall',background:''}).config.bounds.width,30);
});
test('room ownership is enforced: another player cannot place, move or take down in your room; a locked decoration is not placeable',()=>{
  let s=world();const ar=room(s,'alice');s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});
  assert.throws(()=>step(s,bob,'install',{room_key:ar,key:'decor_a',x:0,y:0}),/room owner/);
  s=step(s,alice,'install',{room_key:ar,key:'decor_a',x:0,y:0});
  for(const op of ['move','rotate','uninstall'])assert.throws(()=>step(s,bob,op,{key:'decor_a',x:2,y:2}),/room owner/,op);
  assert.throws(()=>step(s,alice,'install',{room_key:'room_nobody',key:'decor_a',x:0,y:0}),/Unknown room/);
  s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-LAMP'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-LAMP',key:'decor_l'});
  s=step(s,gm,'remove_copy',{key:'decor_l'});
  assert.deepEqual(PLAYER_OPS.has('install')&&PLAYER_OPS.has('move')&&PLAYER_OPS.has('rotate')&&PLAYER_OPS.has('uninstall'),true);
  for(const gone of ['add_decoration','move_decoration','rotate_decoration','remove_decoration','add_decoration_art'])assert.equal(PLAYER_OPS.has(gone),false,gone);
});
test('GM-only: unlock, lock again, acquire and remove copy are refused for a player',()=>{
  let s=world();
  for(const [op,p] of [['unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'}],['lock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'}],['acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'}],['remove_copy',{key:'decor_a'}],['update_definitions',{definitions:[dec('FAC-DECOR-TEST-RUG')]}]])
    assert.throws(()=>step(s,alice,op,p),/GM/,op);
  assert.throws(()=>step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-NOPE'}),/Unknown/);
  assert.throws(()=>step(s,gm,'acquire',{facility_ref:'FAC-DECOR-NOPE',key:'decor_a'}),/locked|Unknown/);
});
test('Remove copy… and Lock again… work for decorations: placed copies leave their room, the unlock and definition stay, lock waits for the last copy',()=>{
  let s=world();const ar=room(s,'alice');s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});
  s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_b'});
  s=step(s,alice,'install',{room_key:ar,key:'decor_a',x:0,y:0});
  assert.deepEqual(facilityCopies(s,'FAC-DECOR-TEST-RUG').map(c=>[c.key,c.room_key,c.room_kind,c.owner_user_id,c.staffed]),[['decor_b',null,null,null,0],['decor_a',ar,'personal','alice',0]],'not placed first');
  assert.throws(()=>step(s,gm,'lock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'}),/2 copies owned/);
  const rev=site(s).rooms.find(r=>r.key===ar).revision;
  s=step(s,gm,'remove_copy',{key:'decor_a'});
  assert.equal(placedDecoration(s,'decor_a'),undefined);assert.equal(s.decor_inventory.length,1);assert.equal(site(s).rooms.find(r=>r.key===ar).revision,rev+1);
  assert.ok(decorations(s).has('FAC-DECOR-TEST-RUG'));assert.ok(s.core.guild_state.unlocked_facility_refs.includes('FAC-DECOR-TEST-RUG'));
  assert.deepEqual(step(s,gm,'remove_copy',{key:'decor_a'}),s,'removing it again changes nothing');
  s=step(s,gm,'remove_copy',{key:'decor_b'});assert.equal(facilityCopies(s,'FAC-DECOR-TEST-RUG').length,0);
  s=step(s,gm,'lock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});
  assert.ok(!s.core.guild_state.unlocked_facility_refs.includes('FAC-DECOR-TEST-RUG'));assert.deepEqual(step(s,gm,'lock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'}),s,'locking it again changes nothing');
});
test('a guild rank can unlock a decoration; Lock again… is refused then, like a facility',()=>{
  let s=world();
  s=step(s,gm,'set_rank_table',{rules:s.config.rank_rules.map((r,i)=>({...r,unlock_refs:i===0?['FAC-DECOR-TEST-LAMP','FAC-NOPE']:[]}))});
  assert.deepEqual(s.config.rank_rules[0].unlock_refs,['FAC-DECOR-TEST-LAMP'],'unknown ids are dropped, a decoration id is kept');
  assert.ok(s.core.guild_state.unlocked_facility_refs.includes('FAC-DECOR-TEST-LAMP'));assert.deepEqual(unlockSources(s,'FAC-DECOR-TEST-LAMP').now,[1]);
  assert.throws(()=>step(s,gm,'lock_facility',{facility_ref:'FAC-DECOR-TEST-LAMP'}),/Guild Rank 1/);
});
test('removing a personal room returns its decorations to the pool',()=>{
  let s=world();const ar=room(s,'alice');s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});
  s=step(s,alice,'install',{room_key:ar,key:'decor_a',x:0,y:0});assert.equal(roomRemovalSummary(s,ar).decorations,1);
  const out=step(s,gm,'remove_room',{room_key:ar});assert.equal(out.decor_placed.length,0);assert.equal(out.decor_inventory.length,1);
});

// ---- the move from decoration facilities and the old art library ----
function legacy(){
  // The state shape of 0.20.0: decoration facilities in the catalog, with copies installed in the shared Guildhall and a personal room, plus the art library.
  const old=(id,w,h,extra={})=>fac(id,{category:'Decoration',description:`${id} text`,gm_notes:SECRET,stages:[{key:'base',label:'Standard',width:w,height:h,staffing_slots:0,art:extra.art??'',cost:{gp:75,days:3},benefits:[]}]});
  let s=emptyState();
  s.catalog=[fac('FAC-TEST-FORGE'),old('FAC-DECOR-OLD-BANNER',1,2),old('FAC-DECOR-OLD-TAPESTRY',3,1,{art:'worlds/test/tap.webp'}),old('FAC-DECOR-OLD-RUG',2,2)];
  delete s.decor_catalog;delete s.decor_inventory;delete s.decor_placed;
  s.config.decoration_art=['worlds/test/rug-red.webp','worlds/test/unlisted.webp'];
  s.active=true;s.core={guild_state:{campaign_key:'t',guild_key:'primary',rank:1,shared_defaults:{orders_per_downtime:2,shared_facility_slots:2},unlocked_facility_refs:[]},
    headquarters_states:[{hq_ref:'HQ-TEST-001',location_ref:'LOC-TEST-001',shared_revision:0,rooms:[{key:'common',kind:'shared',owner_user_id:null,revision:0}],installations:[],staffing_slots:[]}]};
  for(const id of ['FAC-TEST-FORGE','FAC-DECOR-OLD-BANNER','FAC-DECOR-OLD-TAPESTRY','FAC-DECOR-OLD-RUG'])s.config.manual_unlock_refs.push(id);
  s.core.guild_state.unlocked_facility_refs=[...s.config.manual_unlock_refs].sort();
  const st=site(s);
  st.rooms.push({key:'room_alice',kind:'personal',owner_user_id:'alice',revision:4});s.personal_layouts.room_alice={bounds:{width:12,height:9},background:'',decorations:[
    {key:'decor_art1',art:'worlds/test/rug-red.webp',x:2,y:3,width:2,height:2,rotation:90},{key:'decor_art2',art:'worlds/test/unlisted.webp',x:6,y:6,width:3,height:3,rotation:0}]};
  s.inventory=[{key:'forge_1',facility_ref:'FAC-TEST-FORGE',stage_key:'base'},{key:'copy_ban1',facility_ref:'FAC-DECOR-OLD-BANNER',stage_key:'base'},{key:'copy_ban2',facility_ref:'FAC-DECOR-OLD-BANNER',stage_key:'base'},
    {key:'copy_tap1',facility_ref:'FAC-DECOR-OLD-TAPESTRY',stage_key:'base'},{key:'copy_rug1',facility_ref:'FAC-DECOR-OLD-RUG',stage_key:'base'}];
  st.installations=[{key:'forge_1',facility_ref:'FAC-TEST-FORGE',room_key:'common',placement:{x:10,y:10,width:3,height:2,rotation:0}},
    {key:'copy_ban1',facility_ref:'FAC-DECOR-OLD-BANNER',room_key:'common',placement:{x:0,y:0,width:2,height:1,rotation:90}},
    {key:'copy_tap1',facility_ref:'FAC-DECOR-OLD-TAPESTRY',room_key:'room_alice',placement:{x:1,y:1,width:3,height:1,rotation:0}}];
  st.staffing_slots=[{key:'slot_f',room_key:'common',installation_key:'forge_1',occupant_hireling_ref:null}];
  st.shared_revision=7;
  return s;
}
test('migration: decoration facilities become decorations, copies and places carry over, art becomes decorations, the forge is untouched',()=>{
  const before=legacy(),s=structuredClone(before);
  assert.equal(migrateDecorations(s),true);
  assert.deepEqual(s.catalog.map(d=>d.id),['FAC-TEST-FORGE']);
  assert.deepEqual(s.decor_catalog.filter(d=>d.id.startsWith('FAC-DECOR-OLD')).map(d=>[d.id,d.entity_type,d.name,d.width,d.height,d.art??'',d.description,d.gm_notes,d.status,d.version]),
    [['FAC-DECOR-OLD-BANNER','Decoration','[TEST] FAC-DECOR-OLD-BANNER',1,2,'','FAC-DECOR-OLD-BANNER text',SECRET,'draft','0.1.0'],
     ['FAC-DECOR-OLD-TAPESTRY','Decoration','[TEST] FAC-DECOR-OLD-TAPESTRY',3,1,'worlds/test/tap.webp','FAC-DECOR-OLD-TAPESTRY text',SECRET,'draft','0.1.0'],
     ['FAC-DECOR-OLD-RUG','Decoration','[TEST] FAC-DECOR-OLD-RUG',2,2,'','FAC-DECOR-OLD-RUG text',SECRET,'draft','0.1.0']]);
  for(const d of s.decor_catalog)assert.doesNotThrow(()=>validateDecoration(d),d.id);
  assert.deepEqual(s.inventory.map(c=>c.key),['forge_1'],'only the real facility copy stays a facility copy');
  assert.deepEqual(site(s).installations.map(i=>i.key),['forge_1']);assert.deepEqual(site(s).staffing_slots.map(x=>x.installation_key),['forge_1']);
  assert.deepEqual(s.decor_inventory.filter(c=>c.key.startsWith('copy_')),[{key:'copy_ban1',decoration_ref:'FAC-DECOR-OLD-BANNER'},{key:'copy_ban2',decoration_ref:'FAC-DECOR-OLD-BANNER'},{key:'copy_tap1',decoration_ref:'FAC-DECOR-OLD-TAPESTRY'},{key:'copy_rug1',decoration_ref:'FAC-DECOR-OLD-RUG'}]);
  assert.deepEqual(s.decor_placed.filter(p=>p.key.startsWith('copy_')),[{key:'copy_ban1',decoration_ref:'FAC-DECOR-OLD-BANNER',room_key:'common',x:0,y:0,width:2,height:1,rotation:90},{key:'copy_tap1',decoration_ref:'FAC-DECOR-OLD-TAPESTRY',room_key:'room_alice',x:1,y:1,width:3,height:1,rotation:0}],'same room, spot, size and rotation');
  assert.equal(site(s).shared_revision,before.core.headquarters_states[0].shared_revision+1);assert.equal(site(s).rooms.find(r=>r.key==='room_alice').revision,before.core.headquarters_states[0].rooms.find(r=>r.key==='room_alice').revision+2,'one for the facility and one for the art');
  for(const id of ['FAC-DECOR-OLD-BANNER','FAC-DECOR-OLD-TAPESTRY','FAC-DECOR-OLD-RUG'])assert.ok(s.core.guild_state.unlocked_facility_refs.includes(id)&&s.config.manual_unlock_refs.includes(id),`${id} stays unlocked`);
  // the old art library
  assert.equal(s.config.decoration_art,undefined);assert.equal(s.personal_layouts.room_alice.decorations,undefined);
  const arts=s.decor_catalog.filter(d=>d.id.startsWith('FAC-DECOR-ART-'));assert.equal(arts.length,2);
  for(const a of arts){assert.match(a.id,/^FAC-DECOR-ART-[0-9A-F]{8}$/);assert.equal(a.status,'draft');assert.doesNotThrow(()=>validateDecoration(a));assert.ok(s.core.guild_state.unlocked_facility_refs.includes(a.id));}
  assert.deepEqual(arts.map(a=>a.name),['Rug red','Unlisted']);
  const red=s.decor_placed.find(p=>p.key==='decor_art1');assert.deepEqual([red.room_key,red.x,red.y,red.width,red.height,red.rotation],['room_alice',2,3,2,2,90]);
  assert.equal(decorations(s).get(red.decoration_ref).art,'worlds/test/rug-red.webp');
  assert.ok(s.decor_inventory.some(c=>c.key==='decor_art2'));
  // slots: the forge alone counts
  assert.equal(slotsUsed(s,'common'),1);
});
test('migration is idempotent and runs inside every state change; running twice changes nothing',()=>{
  const s=legacy();migrateDecorations(s);
  const once=structuredClone(s);
  assert.equal(migrateDecorations(s),false);assert.deepEqual(s,once);
  const viaOp=step(legacy(),gm,'lock');
  assert.deepEqual(viaOp.decor_inventory,once.decor_inventory);assert.deepEqual(viaOp.decor_placed,once.decor_placed);assert.deepEqual(viaOp.catalog,once.catalog);
  const again=step(viaOp,gm,'unlock_editor');assert.deepEqual(again.decor_placed,viaOp.decor_placed);assert.deepEqual(again.decor_catalog,viaOp.decor_catalog);
  assert.deepEqual(planFacilityUpdate([dec('FAC-DECOR-OLD-RUG',{name:'[TEST] FAC-DECOR-OLD-RUG',description:'FAC-DECOR-OLD-RUG text',gm_notes:SECRET,status:'draft',version:'0.1.0',width:2,height:2})],legacy()).rows[0].action,'unchanged','the plan migrates its own copy first');
  assert.equal(migrateDecorations(emptyState()),false,'a fresh state has nothing to move');
  const noKeys=emptyState();delete noKeys.decor_catalog;delete noKeys.decor_inventory;delete noKeys.decor_placed;
  assert.equal(migrateDecorations(noKeys),true);assert.deepEqual([noKeys.decor_catalog,noKeys.decor_inventory,noKeys.decor_placed],[[],[],[]]);assert.equal(migrateDecorations(noKeys),false);
});
test('after the move the new Decoration records update the migrated ones in place (the re-import path)',()=>{
  const s=legacy();migrateDecorations(s);
  const file=[dec('FAC-DECOR-OLD-BANNER',{name:'Banner',version:'1.1.0',width:1,height:2}),dec('FAC-DECOR-OLD-RUG',{name:'Rug',version:'1.1.0'})];
  assert.deepEqual(planFacilityImport(file,new Set([...facilities(s).keys(),...decorations(s).keys()])).rows.map(r=>r.action),['skip','skip'],'Manager import keeps ids it already has');
  const plan=planFacilityUpdate(file,s);assert.deepEqual(plan.rows.map(r=>r.action),['updated','updated']);
  const out=step(s,gm,'update_definitions',{definitions:file});
  assert.equal(decorations(out).get('FAC-DECOR-OLD-BANNER').name,'Banner');assert.deepEqual(out.decor_placed,s.decor_placed);assert.deepEqual(out.decor_inventory,s.decor_inventory);
});
test('player copy: GM notes never reach players for decorations; the projection stays safe and carries the decoration lists',()=>{
  let s=world();s=step(s,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});s=step(s,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:'decor_a'});s=step(s,alice,'install',{room_key:room(s,'alice'),key:'decor_a',x:0,y:0});
  assert.equal(decorations(s).get('FAC-DECOR-TEST-RUG').gm_notes,SECRET);
  const pub=projectPublicState(s);
  assert.equal(JSON.stringify(pub).includes(SECRET),false);assert.equal(pub.decor_catalog.length,2);assert.equal(pub.decor_inventory.length,1);assert.equal(pub.decor_placed.length,1);
  assert.equal(isPublicProjectionSafe(pub),true);
  assert.equal(isPublicProjectionSafe({...pub,decor_catalog:[{id:'x',gm_notes:'leak'}]}),false);
  const exp=buildStateExport({isGM:true,state:s});
  assert.deepEqual(exp.decorations.map(d=>d.id),['FAC-DECOR-TEST-LAMP','FAC-DECOR-TEST-RUG']);assert.equal(exp.decoration_copies.length,1);assert.equal(exp.decorations_placed.length,1);
  assert.equal(JSON.stringify(exp).includes(SECRET),false,'definitions text is not exported');assert.throws(()=>buildStateExport({isGM:false,state:s}),/GM/);
});
test('load_demo adds a demo decoration to the decoration catalog, never to the facilities',()=>{
  const s=step(step(emptyState(),gm,'activate',{hq_ref:'HQ-D-1',location_ref:'LOC-D-1',campaign_key:'t',guild_key:'p'}),gm,'load_demo');
  assert.ok(decorations(s).has('FAC-DECOR-DEMO-RUG'));assert.ok(![...facilities(s).values()].some(d=>/Decoration/i.test(d.category)));
  assert.equal(step(s,gm,'load_demo').decor_catalog.length,1,'running it again adds nothing');
});

// ---- load-time wiring (mocked Foundry) ----
test('on the GM\'s load the move is saved once to the private vault and the public copy; a second load writes nothing',async()=>{
  const hooks={once:{},on:{}},writes=[],infos=[];
  const state=legacy();
  const settings=new Map([['ashen-gate-headquarters.playerAccessEnabled',true],['ashen-gate-headquarters.state',state]]);
  const vault={id:'vault',ownership:{default:0},flags:{},getFlag:(ns,k)=>vault.flags[ns]?.[k],update:async d=>{writes.push(d);for(const [k,v] of Object.entries(d)){const [,ns,key]=k.split('.');(vault.flags[ns]??={})[key]=structuredClone(v);}}};
  globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(o){this.options=o;}render(){}close(){}},HandlebarsApplicationMixin:B=>class extends B{},DialogV2:{wait:async()=>null,prompt:async()=>null}}}};
  globalThis.Hooks={once:(k,f)=>{hooks.once[k]=f;},on:(k,f)=>{(hooks.on[k]??=[]).push(f);return k;},off:()=>{}};
  globalThis.ui={notifications:{warn:()=>{},info:m=>infos.push(m),error:()=>{}}};
  globalThis.document={querySelectorAll:()=>[]};
  const mod={id:'ashen-gate-headquarters',version:MODULE_VERSION};
  globalThis.game={user:gm,users:Object.assign(new Map([['gm',gm]]),{activeGM:gm}),modules:{get:()=>mod},
    settings:{register:()=>{},registerMenu:()=>{},get:(m,k)=>structuredClone(settings.get(`${m}.${k}`)),set:async(m,k,v)=>{settings.set(`${m}.${k}`,v);}},
    keybindings:{register:()=>{}},journal:{get contents(){return vault.flags['ashen-gate-headquarters']?[vault]:[];},get:id=>id==='vault'&&vault.flags['ashen-gate-headquarters']?vault:null},items:{contents:[]},actors:{contents:[]}};
  globalThis.JournalEntry={create:async d=>Object.assign(vault,d,{id:'vault'})};
  await import('../js/main.mjs');hooks.once.init();await hooks.once.ready();
  const full=mod.api.getState();
  assert.deepEqual(full.catalog.map(d=>d.id),['FAC-TEST-FORGE']);assert.equal(full.decor_catalog.length,5);assert.equal(full.decor_placed.length,4);
  assert.equal(full.config.decoration_art,undefined);
  const pub=settings.get('ashen-gate-headquarters.state');
  assert.equal(pub.decor_placed.length,4);assert.equal(JSON.stringify(pub).includes(SECRET),false,'the player copy has no GM notes');assert.equal(pub.catalog.some(d=>/decoration/i.test(d.category)),false);
  assert.ok(writes.length>=1);assert.equal(infos.length,1);assert.match(infos[0],/decorations are now their own list/);
  const rev=full.state_revision;
  // A second load with the migrated vault: nothing to move, nothing written.
  writes.length=0;infos.length=0;hooks.once={};
  await import('../js/main.mjs?again');hooks.once.init();await hooks.once.ready();
  assert.equal(mod.api.getState().state_revision,rev);assert.equal(writes.length,0);assert.equal(infos.length,0);
});
