// 0.20.0: take back an unlock (Lock again…) and an owned copy (Remove copy…). Logic on mocked state; window wiring on mocked Foundry globals.
// Neither proves the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyState,applyOperation,site,facilities,unlockSources,facilityCopies} from '../js/logic.mjs';
import {facilityRow,facilitiesPanel,listFacilitiesTab,CONTENT_ACTIONS} from '../js/facilities-tab.mjs';
import {buildStateExport} from '../js/state-export.mjs';
import {projectPublicState,isPublicProjectionSafe} from '../js/private-state.mjs';
import {PLAYER_OPS} from '../js/player-intent-bridge.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const gm={id:'gm',isGM:true,name:'GM'},alice={id:'alice',isGM:false};
const stage=(key,w,h)=>({key,label:key,width:w,height:h,staffing_slots:1,art:'',benefits:[{name:'Station access',description:'Descriptive only.',recipient:'guild'}]});
const def=id=>({id,entity_type:'Facility',status:'draft',version:'0.1.0',provenance:{sources:['[TEST]']},visibility:'player',refs:[],scope:'generic_rules',name:`[TEST] ${id}`,category:'Profession',placements:['shared','personal'],stages:[stage('base',3,2),stage('expanded',4,3)]});
const step=(s,a,op,p={},now=1000)=>applyOperation(s,a,op,p,now);
function world(){
  let s=step(emptyState(),gm,'import_definitions',{definitions:[def('FAC-TEST-FORGE'),def('FAC-TEST-STUDY'),def('FAC-TEST-LAB')]});
  s=step(s,gm,'activate',{hq_ref:'HQ-TEST-001',location_ref:'LOC-TEST-001',campaign_key:'t',guild_key:'primary'});
  s=step(s,gm,'set_rank_table',{rules:s.config.rank_rules.map((r,i)=>({...r,shared_facility_slots:5,unlock_refs:i===0?['FAC-TEST-LAB']:i===2?['FAC-TEST-STUDY']:[]}))});
  for(const id of ['FAC-TEST-FORGE','FAC-TEST-STUDY'])s=step(s,gm,'unlock_facility',{facility_ref:id});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-FORGE',key:'forge_a'});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-FORGE',key:'forge_b'});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-STUDY',key:'study_a'});
  s=step(s,gm,'add_rooms',{users:[{id:'alice'}]});
  s=step(s,gm,'lock');
  s=step(s,gm,'install',{room_key:'common',key:'forge_a',x:2,y:3});
  return s;
}
const aliceRoom=s=>site(s).rooms.find(r=>r.owner_user_id==='alice').key;

test('lock_facility: refused while any copy is owned, with a message that says what to do',()=>{
  const s=world();
  assert.throws(()=>step(s,gm,'lock_facility',{facility_ref:'FAC-TEST-FORGE'}),/2 copies owned\. Remove them first/);
  assert.throws(()=>step(s,gm,'lock_facility',{facility_ref:'FAC-TEST-STUDY'}),/1 copy owned\. Remove it first/);
  assert.ok(s.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-FORGE'),'nothing changed');
});

test('lock_facility: allowed without copies, back to Locked, idempotent, can be unlocked again; GM only; unknown refused',()=>{
  let s=step(world(),gm,'unlock_facility',{facility_ref:'FAC-TEST-LAB'}); // already rank-unlocked; harmless
  let t=step(world(),gm,'import_definitions',{definitions:[def('FAC-TEST-NEW')]});
  t=step(t,gm,'unlock_facility',{facility_ref:'FAC-TEST-NEW'});
  assert.ok(t.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-NEW'));
  const locked=step(t,gm,'lock_facility',{facility_ref:'FAC-TEST-NEW'});
  assert.ok(!locked.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-NEW'));
  assert.ok(!locked.config.manual_unlock_refs.includes('FAC-TEST-NEW'));
  assert.equal(locked.state_revision,t.state_revision+1);
  const again=step(locked,gm,'lock_facility',{facility_ref:'FAC-TEST-NEW'});
  assert.deepEqual(again,locked,'second run changes nothing');
  assert.throws(()=>step(locked,gm,'acquire',{facility_ref:'FAC-TEST-NEW',key:'n1'}),/locked/);
  const back=step(locked,gm,'unlock_facility',{facility_ref:'FAC-TEST-NEW'});
  assert.ok(back.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-NEW'));
  assert.throws(()=>step(t,alice,'lock_facility',{facility_ref:'FAC-TEST-NEW'}),/GM/);
  assert.throws(()=>step(t,gm,'lock_facility',{facility_ref:'FAC-TEST-NOPE'}),/Unknown facility/);
  assert.throws(()=>applyOperation(emptyState(),gm,'lock_facility',{facility_ref:'FAC-TEST-NEW'}),/activate/);
  assert.ok(s);
});

test('lock_facility and rank unlocks: the current rank wins and is reported; a higher rank unlocks it again later',()=>{
  const s=world();
  assert.deepEqual(unlockSources(s,'FAC-TEST-LAB'),{manual:false,now:[1],later:[]});
  assert.throws(()=>step(s,gm,'lock_facility',{facility_ref:'FAC-TEST-LAB'}),/unlocked by Guild Rank 1/);
  // STUDY is manual and named by rank 3. At rank 1 locking it (after removing its copy) works; the rank-3 listing is "later".
  assert.deepEqual(unlockSources(s,'FAC-TEST-STUDY'),{manual:true,now:[],later:[3]});
  let t=step(s,gm,'remove_copy',{key:'study_a'});
  t=step(t,gm,'lock_facility',{facility_ref:'FAC-TEST-STUDY'});
  assert.ok(!t.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'));
  const r3=step(t,gm,'set_rank',{rank:3});
  assert.ok(r3.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'),'unlocks again when the rank is applied');
  // At rank 3 it is rank-unlocked now, so Lock again is refused.
  assert.throws(()=>step(r3,gm,'lock_facility',{facility_ref:'FAC-TEST-STUDY'}),/Guild Rank 3/);
});

test('remove_copy: an uninstalled copy goes; definition, unlock, other copies and revisions are untouched',()=>{
  const s=world();
  const shared=site(s).shared_revision;
  const next=step(s,gm,'remove_copy',{key:'forge_b'});
  assert.deepEqual(next.inventory.map(c=>c.key).sort(),['forge_a','study_a']);
  assert.equal(site(next).shared_revision,shared,'nothing was placed, so no layout change');
  assert.ok(site(next).installations.some(i=>i.key==='forge_a'));
  assert.ok(facilities(next).has('FAC-TEST-FORGE'));
  assert.ok(next.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-FORGE'));
  assert.equal(next.state_revision,s.state_revision+1);
  assert.deepEqual(step(next,gm,'remove_copy',{key:'forge_b'}),next,'second run changes nothing');
});

test('remove_copy: an installed copy leaves its room, hirelings are unassigned and stay on the roster, revisions bump, others untouched',()=>{
  let s=world();
  const ar=aliceRoom(s);
  s=step(s,gm,'install',{room_key:ar,key:'study_a',x:0,y:0});
  s=step(s,gm,'register_hireling',{hireling_ref:'HIRE-TEST-ADA'});
  s=step(s,gm,'assign_staff',{hireling_ref:'HIRE-TEST-ADA',installation_key:'study_a'});
  s=step(s,gm,'register_hireling',{hireling_ref:'HIRE-TEST-BOB'});
  s=step(s,gm,'assign_staff',{hireling_ref:'HIRE-TEST-BOB',installation_key:'forge_a'});
  assert.deepEqual(facilityCopies(s,'FAC-TEST-STUDY').map(c=>[c.key,c.room_kind,c.owner_user_id,c.staffed]),[['study_a','personal','alice',1]]);
  assert.deepEqual(facilityCopies(s,'FAC-TEST-FORGE').map(c=>c.key),['forge_b','forge_a'],'not placed first');
  const roomRev=site(s).rooms.find(r=>r.key===ar).revision,shared=site(s).shared_revision;
  const next=step(s,gm,'remove_copy',{key:'study_a'});
  const st=site(next);
  assert.ok(!st.installations.some(i=>i.key==='study_a')); assert.ok(!next.inventory.some(c=>c.key==='study_a'));
  assert.ok(!st.staffing_slots.some(x=>x.installation_key==='study_a'));
  assert.equal(next.personnel.hirelings.find(h=>h.hireling_ref==='HIRE-TEST-ADA').employment_status,'active');
  assert.equal(st.staffing_slots.find(x=>x.installation_key==='forge_a').occupant_hireling_ref,'HIRE-TEST-BOB','other stations untouched');
  assert.equal(st.rooms.find(r=>r.key===ar).revision,roomRev+1); assert.equal(st.shared_revision,shared);
  assert.ok(facilities(next).has('FAC-TEST-STUDY')); assert.ok(next.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'));
  // A shared installed copy bumps the shared revision.
  const sh=step(s,gm,'remove_copy',{key:'forge_a'});
  assert.equal(site(sh).shared_revision,shared+1); assert.ok(!site(sh).staffing_slots.some(x=>x.installation_key==='forge_a'));
  assert.equal(sh.personnel.hirelings.length,2);
});

test('remove_copy: the last copy returns the facility to Unlocked; it can then be locked, and acquired again',()=>{
  let s=world();
  s=step(s,gm,'remove_copy',{key:'study_a'});
  const row=facilityRow(facilities(s).get('FAC-TEST-STUDY'),{unlocked:true,owned:s.inventory.filter(c=>c.facility_ref==='FAC-TEST-STUDY').length});
  assert.equal(row.chip,'Unlocked');
  const locked=step(s,gm,'lock_facility',{facility_ref:'FAC-TEST-STUDY'});
  assert.ok(!locked.core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'));
  const again=step(s,gm,'acquire',{facility_ref:'FAC-TEST-STUDY',key:'study_b'});
  assert.ok(again.inventory.some(c=>c.key==='study_b'));
});

test('remove_copy: GM only, not a player operation; exports and player copies stay valid',()=>{
  const s=world();
  assert.throws(()=>step(s,alice,'remove_copy',{key:'forge_b'}),/GM/);
  assert.throws(()=>step(s,gm,'remove_copy',{key:''}),/Invalid copy key/);
  assert.ok(!PLAYER_OPS.has('remove_copy')&&!PLAYER_OPS.has('lock_facility'));
  const next=step(step(s,gm,'remove_copy',{key:'forge_a'}),gm,'remove_copy',{key:'forge_b'});
  const exp=buildStateExport({isGM:true,state:next});
  assert.equal(exp.inventory.length,1); assert.equal(exp.headquarters[0].installations.length,0);
  assert.deepEqual(exp.guild.unlocked_facility_refs,['FAC-TEST-FORGE','FAC-TEST-LAB','FAC-TEST-STUDY']);
  const pub=projectPublicState(next);
  assert.equal(isPublicProjectionSafe(pub),true); assert.equal(pub.inventory.length,1);
  assert.throws(()=>buildStateExport({isGM:false,state:next}),/GM/);
  // A player's own personal-room copy is unaffected when the GM removes someone else's/shared one.
  let t=step(s,gm,'install',{room_key:aliceRoom(s),key:'study_a',x:0,y:0});
  t=step(t,gm,'remove_copy',{key:'forge_a'});
  assert.ok(site(t).installations.some(i=>i.key==='study_a'&&i.room_key===aliceRoom(s)));
});

test('Facilities rows: Remove copy… with copies, Lock again… without, a note for rank unlocks, nothing before activation',()=>{
  const d=id=>({id,name:id,status:'draft',version:'0.1.0',scope:'generic_rules',placements:['shared'],stages:[{key:'s1'}]});
  const rows=[facilityRow(d('FAC-A'),{unlocked:true,owned:2}),facilityRow(d('FAC-B'),{unlocked:true}),facilityRow(d('FAC-C'),{unlocked:true,manual:false,rankNow:2}),facilityRow(d('FAC-D'))];
  const html=facilitiesPanel({},listFacilitiesTab(rows));
  assert.match(html,/data-action="remove-copy" data-id="FAC-A"[^>]*>[^]*?Remove copy…/);
  assert.match(html,/data-action="lock-facility" data-id="FAC-B"[^>]*>[^]*?Lock again…/);
  assert.ok(!html.includes('data-action="lock-facility" data-id="FAC-A"')&&!html.includes('data-action="remove-copy" data-id="FAC-B"'),'lock only without copies');
  assert.ok(!html.includes('data-action="lock-facility" data-id="FAC-C"')&&/Unlocked by Guild Rank 2\./.test(html));
  assert.ok(!html.includes('data-id="FAC-D" type="button"><i class="fa-solid fa-lock"'),'locked facilities offer Unlock only');
  const off=facilitiesPanel({},listFacilitiesTab(rows.map(r=>({...r,active:false}))),{active:false});
  assert.ok(!off.includes('remove-copy')&&!off.includes('lock-facility'));
  assert.ok(CONTENT_ACTIONS.includes('remove-copy')&&CONTENT_ACTIONS.includes('lock-facility'),'kept out of GM Setup');
  assert.ok(/ag-btn--danger" data-action="remove-copy"/.test(html)&&/ag-btn--danger" data-action="lock-facility"/.test(html));
});

// ---- window wiring (mocked Foundry) ----
const hooks = {once: {}, on: {}};
const warnings = [], infos = [], writes = [];
let dialog = null, answer = 'cancel'; const dialogs = []; const queue = [];
const player = {id: 'alice', isGM: false, active: true, name: 'Alice'};
let state = world();
state = step(state, gm, 'add_rooms', {users: [{id: 'alice'}]});
const AR = site(state).rooms.find(r => r.owner_user_id === 'alice').key;
state = step(state, gm, 'install', {room_key: AR, key: 'study_a', x: 0, y: 0});
state = step(state, gm, 'import_definitions', {definitions: [{id: 'FAC-DECOR-TEST-RUG', entity_type: 'Decoration', status: 'draft', version: '0.1.0', provenance: {sources: ['[TEST]']}, visibility: 'player', refs: [], scope: 'generic_rules', name: '[TEST] Rug', width: 2, height: 2}]});
state = step(state, gm, 'unlock_facility', {facility_ref: 'FAC-DECOR-TEST-RUG'});
state = step(state, gm, 'acquire', {facility_ref: 'FAC-DECOR-TEST-RUG', key: 'decor_1'});
state = step(state, gm, 'install', {room_key: AR, key: 'decor_1', x: 3, y: 3});
const settings = new Map([['ashen-gate-headquarters.playerAccessEnabled', true], ['ashen-gate-headquarters.state', state]]);
const vault = {id: 'vault', ownership: {default: 0}, flags: {}, update: async d => { writes.push({vault: d}); }};
globalThis.foundry = {applications: {api: {
  ApplicationV2: class { constructor(o) { this.options = o; } render() {} close() {} },
  HandlebarsApplicationMixin: B => class extends B {},
  DialogV2: {wait: async o => { dialog = o; dialogs.push(o); const act = queue.length ? queue.shift() : answer; return o.buttons.find(b => b.action === act).callback(); }, prompt: async o => { dialog = o; }}
}}};
globalThis.Hooks = {once: (k, f) => { hooks.once[k] = f; }, on: (k, f) => { (hooks.on[k] ??= []).push(f); return k; }, off: () => {}};
globalThis.ui = {notifications: {warn: m => warnings.push(m), info: m => infos.push(m), error: m => warnings.push(m)}};
globalThis.document = {querySelectorAll: () => []};
let menu;
const mod = {id: 'ashen-gate-headquarters', version: MODULE_VERSION};
globalThis.game = {user: gm, users: Object.assign(new Map([['gm', gm], ['alice', player]]), {activeGM: gm}), modules: {get: () => mod},
  settings: {register: () => {}, registerMenu: (_m, _k, o) => { menu = o; }, get: (m, k) => structuredClone(settings.get(`${m}.${k}`)), set: async (m, k, v) => { writes.push({[k]: v}); settings.set(`${m}.${k}`, v); }},
  keybindings: {register: () => {}}, journal: {contents: [], get: () => null}, items: {contents: []}, actors: {contents: []}};
globalThis.JournalEntry = {create: async d => Object.assign(vault, d, {id: 'vault'})};
await import('../js/main.mjs');
hooks.once.init();
await hooks.once.ready();
const app = () => { const a = new menu.type(); clearInterval(a.leaseTimer); a.render = () => { a.rendered = (a.rendered ?? 0) + 1; }; return a; };
const read = () => game.modules.get().api.getState();
const pubRead = () => structuredClone(settings.get('ashen-gate-headquarters.state'));
const click = async (a, dataset) => { writes.length = 0; warnings.length = 0; infos.length = 0; dialog = null; dialogs.length = 0; const btn = {dataset};
  await a.click({target: {closest: sel => sel === 'button' ? btn : null}, preventDefault() {}}, {querySelector: () => null}); };

test('window: Remove copy… asks which copy (unplaced first, default), then confirms with Cancel as default; Cancel writes nothing',async()=>{
  const a=app();a.tab='facilities';
  const html=a.page(read());
  assert.match(html,/data-action="remove-copy" data-id="FAC-TEST-FORGE"/); assert.match(html,/data-action="lock-facility" data-id="FAC-TEST-LAB"|Unlocked by Guild Rank 1/);
  queue.length=0;queue.push('cancel');
  await click(a,{action:'remove-copy',id:'FAC-TEST-FORGE'});
  assert.equal(dialogs.length,1); assert.match(dialogs[0].window.title,/Remove which copy of \[TEST\] FAC-TEST-FORGE\?/);
  const labels=dialogs[0].buttons.map(b=>b.label);
  assert.deepEqual(labels,['Cancel','Copy 1 of 2 · Not placed in a room','Copy 2 of 2 · Installed in the shared Guildhall']);
  assert.ok(dialogs[0].buttons[1].default&&!dialogs[0].buttons[2].default);
  assert.equal(writes.length,0);assert.equal(read().inventory.length,3);
  // Pick the installed copy, then Cancel the confirmation.
  queue.length=0;queue.push('copy:1','cancel');
  await click(a,{action:'remove-copy',id:'FAC-TEST-FORGE'});
  assert.equal(dialogs.length,2);
  const confirm=dialogs[1];
  assert.equal(confirm.window.title,'Remove copy of [TEST] FAC-TEST-FORGE?');
  assert.deepEqual(confirm.buttons.map(b=>b.label),['Cancel','Remove copy']);
  assert.ok(confirm.buttons[0].default&&!confirm.buttons[1].default,'Cancel is the default');
  assert.match(confirm.content,/Installed in the shared Guildhall: it is taken out of the room/);
  assert.equal(writes.length,0);assert.equal(read().inventory.length,3);
  // Confirm: the installed copy is removed with the shared revision attached.
  queue.length=0;queue.push('copy:1','confirm');
  await click(a,{action:'remove-copy',id:'FAC-TEST-FORGE'});
  assert.ok(!read().inventory.some(c=>c.key==='forge_a')); assert.ok(read().inventory.some(c=>c.key==='forge_b'));
  assert.match(infos[0],/Removed a copy of \[TEST\] FAC-TEST-FORGE/);
  // One copy left: no picker, and the confirmation says it is the last one.
  queue.length=0;queue.push('cancel');
  await click(a,{action:'remove-copy',id:'FAC-TEST-FORGE'});
  assert.equal(dialogs.length,1);assert.match(dialogs[0].content,/last copy[^]*back to Unlocked/);
  assert.equal(read().inventory.length,2);
  queue.length=0;
});

test('window: Remove copy… for a copy in a player room names the owner and says it is the last copy',async()=>{
  const a=app();a.tab='facilities';
  queue.length=0;queue.push('cancel');
  await click(a,{action:'remove-copy',id:'FAC-TEST-STUDY'});
  assert.equal(dialogs.length,1);
  assert.match(dialogs[0].content,/Installed in Alice(?:'|&#39;)s room: it is taken out of the room/);
  assert.match(dialogs[0].content,/last copy/);
  queue.length=0;queue.push('confirm');
  await click(a,{action:'remove-copy',id:'FAC-TEST-STUDY'});
  assert.ok(!read().inventory.some(c=>c.key==='study_a'));
  assert.ok(!read().core.headquarters_states[0].installations.some(i=>i.key==='study_a'));
  queue.length=0;
});

test('window: Lock again… is refused with a message while copies exist or the rank unlocks it; allowed with a labelled danger confirmation otherwise',async()=>{
  const a=app();a.tab='facilities';
  await click(a,{action:'lock-facility',id:'FAC-TEST-FORGE'});
  assert.equal(dialog,null);assert.ok(warnings.some(w=>/still has copies/.test(w)),warnings.join('|'));assert.equal(writes.length,0);
  await click(a,{action:'lock-facility',id:'FAC-TEST-LAB'});
  assert.equal(dialog,null);assert.ok(warnings.some(w=>/Guild Rank 1/.test(w)));
  // STUDY has no copy any more (removed above) and a higher rank also lists it.
  queue.length=0;queue.push('cancel');
  await click(a,{action:'lock-facility',id:'FAC-TEST-STUDY'});
  assert.equal(dialog.window.title,'Lock [TEST] FAC-TEST-STUDY again?');
  assert.deepEqual(dialog.buttons.map(b=>b.label),['Cancel','Lock again']);
  assert.ok(dialog.buttons[0].default&&!dialog.buttons[1].default);
  assert.match(dialog.content,/Guild Rank 3 also unlocks it[^]*unlock again when the guild reaches rank 3/);
  assert.equal(writes.length,0);assert.ok(read().core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'));
  queue.length=0;queue.push('confirm');
  await click(a,{action:'lock-facility',id:'FAC-TEST-STUDY'});
  assert.ok(!read().core.guild_state.unlocked_facility_refs.includes('FAC-TEST-STUDY'));
  assert.match(infos[0],/is locked again/);
  queue.length=0;
});

test('window: players cannot reach the new actions',async()=>{
  game.user=player;
  try{
    const a=app();a.tab='facilities';
    await click(a,{action:'remove-copy',id:'FAC-TEST-FORGE'});await click(a,{action:'lock-facility',id:'FAC-TEST-FORGE'});
    assert.equal(writes.length,0);assert.equal(dialog,null);
  }finally{game.user=gm;}
});
