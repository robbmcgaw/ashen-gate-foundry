import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyOperation,site,slotsUsed,isDecoration,rankConfig,demoCatalog} from '../js/logic.mjs';
const gm={id:'gm1',isGM:true}, alice={id:'alice',isGM:false};
const run=(s,a,op,data,now=1000)=>applyOperation(s,a,op,data,now);
const decor=(id,placements)=>({id,entity_type:'Facility',status:'draft',version:'0.1.0',provenance:{sources:['synthetic test']},visibility:'player',refs:[],scope:'generic_rules',name:id,category:'Decoration',placements,stages:[{key:'base',label:'Base',width:1,height:1,staffing_slots:0,art:'',benefits:[]}]});
function guild(){
  let s=emptyState();
  s=run(s,gm,'activate',{hq_ref:'HQ-DEMO-001',location_ref:'LOC-DEMO-001',campaign_key:'test',guild_key:'primary'});
  s=run(s,gm,'load_demo');
  s.catalog.push(decor('FAC-DECOR-RUG',['shared','personal']),decor('FAC-DECOR-LAMP',['shared','personal']),decor('FAC-DECOR-BUST',['shared']));
  for(const ref of ['FAC-DEMO-FORGE','FAC-DEMO-STUDY','FAC-DEMO-DESK','FAC-DECOR-RUG','FAC-DECOR-LAMP','FAC-DECOR-BUST'])s=run(s,gm,'unlock_facility',{facility_ref:ref});
  const own=[['forge_1','FAC-DEMO-FORGE'],['forge_2','FAC-DEMO-FORGE'],['study_1','FAC-DEMO-STUDY'],['desk_1','FAC-DEMO-DESK'],['rug_1','FAC-DECOR-RUG'],['rug_2','FAC-DECOR-RUG'],['lamp_1','FAC-DECOR-LAMP'],['bust_1','FAC-DECOR-BUST']];
  for(const [key,facility_ref] of own)s=run(s,gm,'acquire',{facility_ref,key});
  return run(s,alice,'lock',{});
}
test('isDecoration matches the Decoration category only', () => {
  assert.equal(isDecoration({category:'Decoration'}), true);
  assert.equal(isDecoration({category:' decoration '}), true);
  assert.equal(isDecoration({category:'Profession'}), false);
  assert.equal(isDecoration({}), false);
  assert.equal(isDecoration(undefined), false);
});
test('shared: installed decorations do not use a slot; a workbench still does; the limit is unchanged', () => {
  let s=guild();
  assert.equal(rankConfig(s).shared_facility_slots,2);
  s=run(s,alice,'install',{key:'rug_1',room_key:'common',x:0,y:0});
  s=run(s,alice,'install',{key:'rug_2',room_key:'common',x:1,y:0});
  s=run(s,alice,'install',{key:'bust_1',room_key:'common',x:2,y:0});
  assert.equal(site(s).installations.length,3);
  assert.equal(slotsUsed(s,'common'),0);
  s=run(s,alice,'install',{key:'forge_1',room_key:'common',x:0,y:5});
  assert.equal(slotsUsed(s,'common'),1);
  s=run(s,alice,'install',{key:'study_1',room_key:'common',x:8,y:5});
  assert.equal(slotsUsed(s,'common'),2);
  const before=JSON.stringify(s);
  assert.throws(()=>run(s,alice,'install',{key:'forge_2',room_key:'common',x:16,y:5}),/No facility slots/);
  assert.equal(JSON.stringify(s),before);
  // a decoration still installs when the slots are full
  s=run(s,alice,'install',{key:'lamp_1',room_key:'common',x:3,y:0});
  assert.equal(slotsUsed(s,'common'),2);
  assert.equal(site(s).installations.length,6);
});
test('shared: a decoration still has to fit the room', () => {
  const s=guild();
  assert.throws(()=>run(s,alice,'install',{key:'rug_1',room_key:'common',x:500,y:0}));
});
test('uninstalling a workbench frees its slot; uninstalling a decoration changes no count', () => {
  let s=guild();
  s=run(s,alice,'install',{key:'forge_1',room_key:'common',x:0,y:5});
  s=run(s,alice,'install',{key:'rug_1',room_key:'common',x:0,y:0});
  assert.equal(slotsUsed(s,'common'),1);
  s=run(s,alice,'uninstall',{key:'rug_1'});
  assert.equal(slotsUsed(s,'common'),1);
  s=run(s,alice,'uninstall',{key:'forge_1'});
  assert.equal(slotsUsed(s,'common'),0);
});
test('personal room: one personal slot, decorations do not use it', () => {
  let s=guild();
  s=run(s,gm,'add_rooms',{users:[{id:'alice'}]});
  const room=site(s).rooms.find(x=>x.owner_user_id==='alice');
  s=run(s,alice,'install',{key:'rug_1',room_key:room.key,x:0,y:0});
  s=run(s,alice,'install',{key:'lamp_1',room_key:room.key,x:1,y:0});
  assert.equal(slotsUsed(s,room.key),0);
  s=run(s,alice,'install',{key:'desk_1',room_key:room.key,x:4,y:4});
  assert.equal(slotsUsed(s,room.key),1);
  s=run(s,gm,'acquire',{facility_ref:'FAC-DEMO-DESK',key:'desk_2'});
  assert.throws(()=>run(s,alice,'install',{key:'desk_2',room_key:room.key,x:8,y:4}),/No facility slots/);
  s=run(s,gm,'acquire',{facility_ref:'FAC-DECOR-RUG',key:'rug_3'});
  s=run(s,alice,'install',{key:'rug_3',room_key:room.key,x:6,y:0});
  assert.equal(slotsUsed(s,room.key),1);
});
test('saved data is untouched: a missing definition still counts as a slot; no state fields are added', () => {
  let s=guild();
  s=run(s,alice,'install',{key:'forge_1',room_key:'common',x:0,y:5});
  const keys=Object.keys(site(s).installations[0]).sort();
  assert.deepEqual(keys,['facility_ref','key','placement','room_key']);
  s.catalog=s.catalog.filter(d=>d.id!=='FAC-DEMO-FORGE');
  assert.equal(slotsUsed(s,'common'),1);
});
