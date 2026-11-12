// 0.19.0: facility description / gm_notes / stage cost, "Update definitions from a file", and "Remove personal room".
// Logic runs on mocked state; the window wiring runs on mocked Foundry globals. Neither proves the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {emptyState,applyOperation,site,validateDefinition,validateCost,planFacilityUpdate,roomRemovalSummary,costText,facilities} from '../js/logic.mjs';
import {projectPublicState,isPublicProjectionSafe} from '../js/private-state.mjs';
import {buildPlayerView} from '../js/player-view.mjs';
import {buildStateExport} from '../js/state-export.mjs';
import {PLAYER_OPS} from '../js/player-intent-bridge.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const SECRET='[TEST] GM-ONLY-SECRET-NOTE';
const gm={id:'gm',isGM:true,name:'GM'},alice={id:'alice',isGM:false},bob={id:'bob',isGM:false};
const stage=(key,w,h,extra={})=>({key,label:key==='base'?'Basic':'Expanded',width:w,height:h,staffing_slots:1,art:'',benefits:[{name:'Station access',description:'Descriptive only.',recipient:'guild'}],...extra});
const def=(id,extra={})=>({id,entity_type:'Facility',status:'draft',version:'0.1.0',provenance:{sources:['[TEST]']},visibility:'player',refs:[],scope:'generic_rules',name:`[TEST] ${id}`,category:'Profession',placements:['shared','personal'],
  stages:[stage('base',3,2),stage('expanded',4,3)],...extra});
const WITH_FIELDS=()=>def('FAC-TEST-FORGE',{description:'A bench of anvils.',gm_notes:SECRET,
  stages:[stage('base',3,2,{cost:{gp:300,days:21},benefits:[{name:'Station access',description:'Descriptive only.',recipient:'guild'}]}),stage('expanded',4,3,{cost:{gp:600,days:14,upkeep_gp:5}})]});
const step=(s,a,op,p={},now=1000)=>applyOperation(s,a,op,p,now);
const DEC=()=>({id:'FAC-DECOR-TEST-RUG',entity_type:'Decoration',status:'draft',version:'0.1.0',provenance:{sources:['[TEST]']},visibility:'player',refs:[],scope:'generic_rules',name:'[TEST] Rug',description:'A rug.',width:2,height:2});
/** The decoration with n acquired copies keyed decor_<name>. */
const withDecor=(s,keys)=>{let t=step(s,gm,'import_definitions',{definitions:[DEC()]});t=step(t,gm,'unlock_facility',{facility_ref:'FAC-DECOR-TEST-RUG'});for(const k of keys)t=step(t,gm,'acquire',{facility_ref:'FAC-DECOR-TEST-RUG',key:k});return t;};

function world(defs=[WITH_FIELDS(),def('FAC-TEST-STUDY')]){
  let s=step(emptyState(),gm,'import_definitions',{definitions:defs});
  s=step(s,gm,'activate',{hq_ref:'HQ-TEST-001',location_ref:'LOC-TEST-001',campaign_key:'t',guild_key:'primary'});
  s=step(s,gm,'set_rank_table',{rules:s.config.rank_rules.map(r=>({...r,shared_facility_slots:5}))});
  for(const id of ['FAC-TEST-FORGE','FAC-TEST-STUDY'])s=step(s,gm,'unlock_facility',{facility_ref:id});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-FORGE',key:'forge_a'});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-FORGE',key:'forge_b'});
  s=step(s,gm,'acquire',{facility_ref:'FAC-TEST-STUDY',key:'study_a'});
  s=step(s,gm,'lock');
  s=step(s,gm,'install',{room_key:'common',key:'forge_a',x:2,y:3});
  s=step(s,gm,'rotate',{key:'forge_a'}); // 90 degrees: 2x3
  return s;
}
const edited=(s,id,f)=>{const d=structuredClone(facilities(s).get(id));f(d);return d;};

test('new optional fields validate: description, gm_notes and stage cost', () => {
  assert.equal(validateDefinition(WITH_FIELDS()), true);
  assert.equal(validateDefinition(def('FAC-TEST-PLAIN')), true, 'definitions without the fields still validate');
  const bad = f => { const d = WITH_FIELDS(); f(d); return () => validateDefinition(d); };
  assert.throws(bad(d => { d.description = 'x'.repeat(601); }), /Description/);
  assert.throws(bad(d => { d.description = 5; }), /Description/);
  assert.throws(bad(d => { d.gm_notes = 'x'.repeat(801); }), /GM notes/);
  assert.equal(bad(d => { d.description = 'x'.repeat(600); d.gm_notes = 'y'.repeat(800); })(), true);
  assert.throws(bad(d => { d.stages[0].cost = {gp: -1, days: 1}; }), /gp/);
  assert.throws(bad(d => { d.stages[0].cost = {gp: 1.5, days: 1}; }), /gp/);
  assert.throws(bad(d => { d.stages[0].cost = {gp: 1}; }), /days/);
  assert.throws(bad(d => { d.stages[0].cost = {gp: 1, days: 1, upkeep_gp: 'x'}; }), /upkeep_gp/);
  assert.throws(bad(d => { d.stages[0].cost = {gp: 1, days: 1, sneaky: 1}; }), /unknown field/);
  assert.throws(() => validateCost(null), /object/);
  assert.equal(validateCost({gp: 0, days: 0}), true);
});

test('costText: Build for the first stage, Upgrade after, upkeep only when set', () => {
  const d = WITH_FIELDS();
  assert.equal(costText(d.stages[0], 0), 'Build 300 gp, 21 days');
  assert.equal(costText(d.stages[1], 1), 'Upgrade 600 gp, 14 days, upkeep 5 gp');
  assert.equal(costText({cost: {gp: 1, days: 1}}, 0), 'Build 1 gp, 1 day');
  assert.equal(costText(stage('base', 1, 1), 0), '');
});

test('gm_notes never reaches players: public projection, player view, export, embed data', () => {
  const s = world();
  const full = step(s, gm, 'add_rooms', {users: [{id: 'alice'}]});
  assert.ok(JSON.stringify(full).includes(SECRET), 'the private state keeps the notes');
  const pub = projectPublicState(full);
  assert.ok(!JSON.stringify(pub).includes(SECRET));
  assert.equal(facilities(pub).get('FAC-TEST-FORGE').description, 'A bench of anvils.', 'description is player-visible');
  assert.equal(isPublicProjectionSafe(pub), true);
  assert.equal(isPublicProjectionSafe(full.catalog ? {...pub, catalog: full.catalog} : pub), false, 'a public copy that carries gm_notes is unsafe');
  const actor = {testUserPermission: () => true};
  const view = buildPlayerView(full, actor, [{id: 'alice', name: 'Alice', isGM: false}]);
  assert.ok(!JSON.stringify(view).includes(SECRET));
  const exp = buildStateExport({isGM: true, state: full});
  assert.ok(!JSON.stringify(exp).includes(SECRET));
  assert.throws(() => buildStateExport({isGM: false, state: full}), /GM/);
});

test('the player-authorized operations do not include the new ones', () => {
  assert.ok(!PLAYER_OPS.has('update_definitions') && !PLAYER_OPS.has('remove_room'));
});

test('update: an installed copy keeps its placement, rotation, stage, unlock and acquired copies; new fields arrive', () => {
  const s = world();
  const before = structuredClone(site(s).installations.find(i => i.key === 'forge_a'));
  const incoming = edited(s, 'FAC-TEST-FORGE', d => {
    d.name = '[TEST] Forge (renamed)'; d.description = 'New text.'; d.gm_notes = 'new notes'; d.version = '1.0.0'; d.status = 'approved';
    d.stages[0].benefits = [{name: 'Station access', description: 'Descriptive only.', recipient: 'guild'}];
    d.stages[0].cost = {gp: 350, days: 20};
  });
  const next = step(s, gm, 'update_definitions', {definitions: [incoming]});
  const d = facilities(next).get('FAC-TEST-FORGE');
  assert.equal(d.name, '[TEST] Forge (renamed)'); assert.equal(d.description, 'New text.'); assert.equal(d.stages[0].cost.gp, 350); assert.equal(d.version, '1.0.0');
  assert.deepEqual(site(next).installations.find(i => i.key === 'forge_a'), before, 'x, y, rotation and size are untouched');
  assert.deepEqual(next.inventory, s.inventory, 'acquired copies and their stages are untouched');
  assert.deepEqual(next.core.guild_state.unlocked_facility_refs, s.core.guild_state.unlocked_facility_refs);
  assert.equal(next.core.guild_state.rank, s.core.guild_state.rank);
  assert.equal(next.catalog.length, s.catalog.length, 'unrelated definitions untouched');
  assert.deepEqual(facilities(next).get('FAC-TEST-STUDY'), facilities(s).get('FAC-TEST-STUDY'));
});

test('update: a price benefit removed and cost added is a plain definition update', () => {
  const old = def('FAC-TEST-PRICE', {stages: [stage('base', 3, 2, {benefits: [
    {name: 'Station access', description: 'x', recipient: 'guild'}, {name: 'Price', description: 'Suggested price: 300 gp and 21 days', recipient: 'guild'}]})]});
  const s = world([old, def('FAC-TEST-FORGE'), def('FAC-TEST-STUDY')]);
  const fixed = edited(s, 'FAC-TEST-PRICE', d => { d.description = 'A place.'; d.stages[0].benefits = [d.stages[0].benefits[0]]; d.stages[0].cost = {gp: 300, days: 21}; });
  const plan = planFacilityUpdate([fixed], s);
  assert.deepEqual(plan.counts, {new: 0, updated: 1, unchanged: 0, refused: 0});
  assert.match(plan.rows[0].changes.join(';'), /description/); assert.match(plan.rows[0].changes.join(';'), /benefits/); assert.match(plan.rows[0].changes.join(';'), /cost/);
  const next = step(s, gm, 'update_definitions', {definitions: [fixed]});
  assert.deepEqual(facilities(next).get('FAC-TEST-PRICE').stages[0].benefits.map(b => b.name), ['Station access']);
});

test('update: a bigger stage that still fits resizes the installed piece in place and bumps the shared revision', () => {
  const s = world();
  const rev = site(s).shared_revision;
  const incoming = edited(s, 'FAC-TEST-FORGE', d => { d.stages[0].width = 5; d.stages[0].height = 3; d.stages[0].staffing_slots = 2; });
  const next = step(s, gm, 'update_definitions', {definitions: [incoming]});
  const ins = site(next).installations.find(i => i.key === 'forge_a');
  assert.deepEqual([ins.placement.x, ins.placement.y, ins.placement.rotation, ins.placement.width, ins.placement.height], [2, 3, 90, 3, 5], 'rotated footprint of the new size');
  assert.equal(site(next).staffing_slots.filter(x => x.installation_key === 'forge_a').length, 2, 'staffing slots follow the new capacity');
  assert.equal(site(next).shared_revision, rev + 1);
});

test('update: removing a stage key with an acquired or installed copy is refused, with a reason, and nothing is written', () => {
  const s = world();
  const dropBase = edited(s, 'FAC-TEST-FORGE', d => { d.stages = d.stages.filter(t => t.key !== 'base'); d.name = 'Changed'; });
  const plan = planFacilityUpdate([dropBase], s);
  assert.equal(plan.rows[0].action, 'refused'); assert.deepEqual(plan.counts, {new: 0, updated: 0, unchanged: 0, refused: 1});
  assert.match(plan.rows[0].reasons[0], /Removes stage "Basic".*2 copies.*1 installed/);
  const same = step(s, gm, 'update_definitions', {definitions: [dropBase]});
  assert.deepEqual(same, s, 'a refused update changes nothing, not even the revision');
  // A stage nobody is at can go.
  const dropExpanded = edited(s, 'FAC-TEST-FORGE', d => { d.stages = d.stages.filter(t => t.key !== 'expanded'); });
  assert.equal(planFacilityUpdate([dropExpanded], s).rows[0].action, 'updated');
  // Upgrading the copy to 'expanded' makes that key protected.
  const up = step(s, gm, 'upgrade', {key: 'forge_b', stage_key: 'expanded'});
  assert.equal(planFacilityUpdate([dropExpanded], up).rows[0].action, 'refused');
});

test('update: a shrink or growth that no longer fits the room or overlaps is refused; other rows still apply', () => {
  let s = world();
  s = step(s, gm, 'install', {room_key: 'common', key: 'study_a', x: 4, y: 3}); // right next to the rotated forge (x 2-3)
  const grows = edited(s, 'FAC-TEST-FORGE', d => { d.stages[0].width = 9; d.stages[0].height = 9; });
  const plan = planFacilityUpdate([grows, edited(s, 'FAC-TEST-STUDY', d => { d.description = 'Fine.'; })], s);
  assert.equal(plan.rows[0].action, 'refused'); assert.match(plan.rows[0].reasons.join(' '), /overlap|no longer fit/);
  assert.equal(plan.rows[1].action, 'updated');
  const next = step(s, gm, 'update_definitions', {definitions: [grows, edited(s, 'FAC-TEST-STUDY', d => { d.description = 'Fine.'; })]});
  assert.equal(facilities(next).get('FAC-TEST-FORGE').stages[0].width, 3, 'refused definition kept as it was');
  assert.equal(facilities(next).get('FAC-TEST-STUDY').description, 'Fine.');
  const huge = edited(s, 'FAC-TEST-FORGE', d => { d.stages[0].width = 40; });
  assert.match(planFacilityUpdate([huge], s).rows[0].reasons.join(' '), /no longer fit the room/);
  const sharedOnly = edited(s, 'FAC-TEST-STUDY', d => { d.placements = ['personal']; });
  assert.match(planFacilityUpdate([sharedOnly], s).rows[0].reasons.join(' '), /no longer be allowed/);
});

test('update: shrinking staffing below stationed hirelings is refused', () => {
  let s = world();
  s = step(s, gm, 'register_hireling', {hireling_ref: 'HIRE-TEST-ADA'});
  s = step(s, gm, 'assign_staff', {hireling_ref: 'HIRE-TEST-ADA', installation_key: 'forge_a'});
  const fewer = edited(s, 'FAC-TEST-FORGE', d => { d.stages[0].staffing_slots = 0; });
  assert.match(planFacilityUpdate([fewer], s).rows[0].reasons.join(' '), /hirelings stationed/);
});

test('update: idempotent, unchanged rows write nothing, new ids are added, GM only, bad files blocked', () => {
  const s = world();
  const incoming = edited(s, 'FAC-TEST-FORGE', d => { d.description = 'Again.'; });
  const fresh = def('FAC-TEST-NEW');
  const once = step(s, gm, 'update_definitions', {definitions: [incoming, fresh]});
  assert.equal(facilities(once).has('FAC-TEST-NEW'), true);
  const plan = planFacilityUpdate([incoming, fresh], once);
  assert.deepEqual(plan.counts, {new: 0, updated: 0, unchanged: 2, refused: 0});
  const twice = step(once, gm, 'update_definitions', {definitions: [incoming, fresh]});
  assert.deepEqual(twice, once, 'second run: identical state, same state_revision');
  assert.equal(planFacilityUpdate(JSON.parse(JSON.stringify({records: [incoming]})), once).rows[0].action, 'unchanged', 'records[] wrapper and key order do not matter');
  assert.throws(() => step(s, alice, 'update_definitions', {definitions: [incoming]}), /GM/);
  assert.throws(() => step(s, gm, 'update_definitions', {definitions: []}), /1–200/);
  assert.throws(() => step(s, gm, 'update_definitions', {definitions: [{id: 'x'}]}), /Update blocked/);
  assert.throws(() => step(s, gm, 'update_definitions', {definitions: [incoming, incoming]}), /more than once/);
  // Works before the Guildhall exists too: library data.
  const lib = step(emptyState(), gm, 'import_definitions', {definitions: [def('FAC-TEST-FORGE')]});
  const libNext = step(lib, gm, 'update_definitions', {definitions: [WITH_FIELDS()]});
  assert.equal(facilities(libNext).get('FAC-TEST-FORGE').gm_notes, SECRET); assert.equal(libNext.active, false);
});

test('remove_room: facilities return to the pool, hirelings unassigned, decorations return to the pool, others untouched', () => {
  let s = world();
  s = step(s, gm, 'add_rooms', {users: [{id: 'alice'}, {id: 'bob'}]});
  const ar = site(s).rooms.find(r => r.owner_user_id === 'alice').key, br = site(s).rooms.find(r => r.owner_user_id === 'bob').key;
  s = withDecor(s, ['decor_1', 'decor_2', 'decor_b']);
  s = step(s, alice, 'install', {room_key: ar, key: 'decor_1', x: 0, y: 0});
  s = step(s, alice, 'install', {room_key: ar, key: 'decor_2', x: 3, y: 0});
  s = step(s, bob, 'install', {room_key: br, key: 'decor_b', x: 0, y: 0});
  s = step(s, gm, 'install', {room_key: ar, key: 'study_a', x: 1, y: 1});
  s = step(s, gm, 'register_hireling', {hireling_ref: 'HIRE-TEST-ADA'});
  s = step(s, gm, 'assign_staff', {hireling_ref: 'HIRE-TEST-ADA', installation_key: 'study_a'}); // the Study has a staffing slot in this fixture
  assert.deepEqual(roomRemovalSummary(s, ar), {kind: 'personal', owner_user_id: 'alice', facilities: 1, hirelings: 1, decorations: 2});
  const shared = site(s).shared_revision, bobRoom = structuredClone(site(s).rooms.find(r => r.key === br)), bobLayout = structuredClone(s.personal_layouts[br]);
  const next = step(s, gm, 'remove_room', {room_key: ar});
  const st = site(next);
  assert.ok(!st.rooms.some(r => r.key === ar)); assert.equal(next.personal_layouts[ar], undefined);
  assert.ok(!st.installations.some(i => i.key === 'study_a')); assert.ok(next.inventory.some(c => c.key === 'study_a'), 'back in the acquired pool');
  assert.ok(!st.staffing_slots.some(x => x.installation_key === 'study_a'));
  assert.equal(next.personnel.hirelings.find(h => h.hireling_ref === 'HIRE-TEST-ADA').employment_status, 'active', 'still on the roster');
  assert.deepEqual(st.rooms.find(r => r.key === br), bobRoom); assert.deepEqual(next.personal_layouts[br], bobLayout);
  assert.ok(st.rooms.some(r => r.key === 'common')); assert.ok(st.installations.some(i => i.key === 'forge_a'), 'shared Guildhall untouched');
  assert.equal(st.shared_revision, shared + 1); assert.deepEqual(next.decor_inventory.map(c => c.key).sort(), ['decor_1', 'decor_2', 'decor_b'], 'all three copies stay owned'); assert.deepEqual(next.decor_placed.map(d => d.key), ['decor_b'], 'only Bob\'s stays placed');
  assert.equal(next.state_revision, s.state_revision + 1);
  // The returned copy can be installed again, and the room can be created again.
  const again = step(next, gm, 'install', {room_key: 'common', key: 'study_a', x: 10, y: 10});
  assert.ok(site(again).installations.some(i => i.key === 'study_a'));
  const back = step(next, gm, 'add_rooms', {users: [{id: 'alice'}, {id: 'bob'}]});
  assert.equal(site(back).rooms.filter(r => r.kind === 'personal').length, 2);
  const mine = site(back).rooms.find(r => r.owner_user_id === 'alice');
  assert.deepEqual(back.personal_layouts[mine.key], {bounds: {width: 12, height: 9}, background: ''});
  const placed = step(back, alice, 'install', {room_key: mine.key, key: 'study_a', x: 0, y: 0});
  assert.ok(site(placed).installations.some(i => i.room_key === mine.key));
});

test('remove_room: GM only, never the shared Guildhall, unknown rooms refused, empty room needs no shared bump', () => {
  let s = step(world(), gm, 'add_rooms', {users: [{id: 'alice'}]});
  const ar = site(s).rooms.find(r => r.owner_user_id === 'alice').key;
  assert.throws(() => step(s, alice, 'remove_room', {room_key: ar}), /GM/);
  assert.throws(() => step(s, gm, 'remove_room', {room_key: 'common'}), /personal room/);
  assert.throws(() => step(s, gm, 'remove_room', {room_key: 'room_nobody'}), /Unknown room/);
  assert.equal(roomRemovalSummary(s, 'common').kind, 'shared');
  const shared = site(s).shared_revision;
  assert.equal(site(step(s, gm, 'remove_room', {room_key: ar})).shared_revision, shared);
  assert.throws(() => applyOperation(emptyState(), gm, 'remove_room', {room_key: ar}), /activate/);
});

// ---- window wiring (mocked Foundry) ----
const hooks = {once: {}, on: {}};
const warnings = [], infos = [], writes = [];
let dialog = null, answer = 'cancel';
const player = {id: 'alice', isGM: false, active: true, name: 'Alice'};
let state = world();
state = step(state, gm, 'add_rooms', {users: [{id: 'alice'}]});
const AR = site(state).rooms.find(r => r.owner_user_id === 'alice').key;
state = step(state, gm, 'install', {room_key: AR, key: 'study_a', x: 0, y: 0});
state = withDecor(state, ['decor_1']);
state = step(state, gm, 'install', {room_key: AR, key: 'decor_1', x: 3, y: 3});
const settings = new Map([['ashen-gate-headquarters.playerAccessEnabled', true], ['ashen-gate-headquarters.state', state]]);
const vault = {id: 'vault', ownership: {default: 0}, flags: {}, update: async d => { writes.push({vault: d}); }};
globalThis.foundry = {applications: {api: {
  ApplicationV2: class { constructor(o) { this.options = o; } render() {} close() {} },
  HandlebarsApplicationMixin: B => class extends B {},
  DialogV2: {wait: async o => { dialog = o; return o.buttons.find(b => b.action === answer).callback(); }, prompt: async o => { dialog = o; }}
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
const click = async (a, dataset) => { writes.length = 0; warnings.length = 0; infos.length = 0; dialog = null; const btn = {dataset};
  await a.click({target: {closest: sel => sel === 'button' ? btn : null}, preventDefault() {}}, {querySelector: () => null}); };

test('Facilities tab rows show description, per-stage cost and a GM-only notes fold; the Guildhall inspector shows description and cost', () => {
  const a = app(); a.tab = 'facilities';
  const html = a.page(read());
  assert.match(html, /A bench of anvils\./);
  assert.match(html, /Basic:<\/span> Build 300 gp, 21 days/); assert.match(html, /Expanded:<\/span> Upgrade 600 gp, 14 days, upkeep 5 gp/);
  assert.match(html, /data-ag-fold-key="facility-notes-FAC-TEST-FORGE"[^]*GM notes[^]*GM-ONLY-SECRET-NOTE/);
  assert.match(html, /data-aghq-update/, 'Update definitions from a file… sits beside the importer');
  assert.match(html, /Update definitions from a file…/);
  a.tab = 'builder'; a.selectedCopy = 'forge_a';
  const b = a.page(read());
  assert.match(b, /A bench of anvils\./); assert.match(b, /Suggested cost:<\/strong> Build 300 gp, 21 days/); assert.match(b, /Headquarters does not charge it/);
  assert.ok(!b.includes('GM-ONLY-SECRET-NOTE'), 'notes only on the GM Facilities tab');
});

test('player Benefits tab lists only real benefits, never description, cost or notes', () => {
  game.user = player;
  try {
    const a = app(); a.tab = 'benefits';
    const html = a.page(pubRead());
    assert.match(html, /Station access/);
    assert.ok(!/A bench of anvils|Build 300|GM-ONLY|Price/.test(html), 'only the benefits array is listed');
    const fac = app(); fac.tab = 'builder'; fac.selectedCopy = 'forge_a';
    const inspector = fac.page(pubRead());
    assert.match(inspector, /A bench of anvils\./); assert.ok(!inspector.includes('GM-ONLY-SECRET-NOTE'));
    assert.ok(!JSON.stringify(pubRead()).includes('GM-ONLY-SECRET-NOTE'), 'the player copy of the state has no notes');
  } finally { game.user = gm; }
});

test('update flow: pick a file, see the preview, Cancel writes nothing, the labelled action updates and keeps the placement', async () => {
  const a = app(); a.tab = 'facilities';
  const placementBefore = structuredClone(read().core.headquarters_states[0].installations.find(i => i.key === 'forge_a').placement);
  const incoming = edited(read(), 'FAC-TEST-FORGE', d => { d.description = 'Edited in the file.'; d.stages[0].cost = {gp: 400, days: 10}; });
  const dropBase = edited(read(), 'FAC-TEST-STUDY', d => { d.stages = [d.stages[1]]; });
  const file = {text: async () => JSON.stringify([incoming, dropBase, def('FAC-TEST-BRAND-NEW')])};
  writes.length = 0;
  await a.updateFile(file);
  assert.ok(a.updatePayload && a.rendered === 1);
  const html = a.page(read());
  assert.match(html, /data-update-count="updated">Updated 1/); assert.match(html, /data-update-count="new">New 1/); assert.match(html, /data-update-count="refused">Refused 1/); assert.match(html, /data-update-count="unchanged">Unchanged 0/);
  assert.match(html, /Removes stage &quot;Basic&quot;/);
  assert.match(html, /data-action="update-apply">Update 2 facility definitions…/);
  assert.match(html, /data-action="update-cancel">Cancel/);
  assert.equal(writes.length, 0, 'picking a file writes nothing');
  answer = 'cancel'; await click(a, {action: 'update-apply'});
  assert.deepEqual(dialog.buttons.map(b => b.label), ['Cancel', 'Update 2 facility definitions']);
  assert.ok(dialog.buttons[0].default && !dialog.buttons[1].default, 'Cancel is the default');
  assert.equal(dialog.window.title, 'Update 2 facility definitions?');
  assert.equal(writes.length, 0); assert.equal(read().catalog.length, 2);
  answer = 'confirm'; await click(a, {action: 'update-apply'});
  assert.equal(read().catalog.length, 3); assert.equal(facilities(read()).get('FAC-TEST-FORGE').description, 'Edited in the file.');
  assert.deepEqual(read().core.headquarters_states[0].installations.find(i => i.key === 'forge_a').placement, placementBefore);
  assert.equal(facilities(read()).get('FAC-TEST-STUDY').stages.length, 2, 'refused row left as it was');
  assert.equal(a.updatePayload, null); assert.match(infos[0], /Updated 1 facility definition and added 1 new facility/);
  // Second run with the same file: nothing to apply, nothing written.
  await a.updateFile(file);
  const again = a.page(read());
  assert.match(again, /data-update-count="updated">Updated 0/); assert.match(again, /Unchanged 2/);
  assert.ok(!again.includes('data-action="update-apply"'), 'no apply button when there is nothing to apply (the refused row stays refused)');
  await click(a, {action: 'update-cancel'}); assert.equal(a.updatePayload, null);
});

test('update flow: a bad file is reported and nothing is previewed; players cannot reach it', async () => {
  const a = app(); a.tab = 'facilities';
  await a.updateFile({text: async () => '{"nope":1}'}); warnings.length = 0;
  await a.updateFile({text: async () => '{"nope":1}'});
  assert.equal(a.updatePayload, null); assert.match(warnings[0], /Expected a JSON array/);
  await a.updateFile({text: async () => 'not json'}); assert.equal(a.updatePayload, null);
  game.user = player; warnings.length = 0;
  try { await a.updateFile({text: async () => '[]'}); assert.match(warnings[0], /GM only/); } finally { game.user = gm; }
});

test('Remove personal room…: sits on Personal Quarters (GM only), names the owner, counts, Cancel default; confirm removes it', async () => {
  const a = app(); a.tab = 'quarters'; a.selectedRoom = AR;
  const html = a.page(read());
  assert.match(html, /data-action="remove-room"[^>]*>[^]*Remove personal room…/);
  game.user = player; try { assert.ok(!app().page(pubRead()).includes('data-action="remove-room"'), 'players do not see it'); } finally { game.user = gm; }
  answer = 'cancel'; await click(a, {action: 'remove-room'});
  assert.equal(dialog.window.title, "Remove Alice's room?");
  assert.deepEqual(dialog.buttons.map(b => b.label), ['Cancel', "Remove Alice's room"]);
  assert.ok(dialog.buttons[0].default && !dialog.buttons[1].default); assert.ok(dialog.classes.includes('ag-dialog--danger'));
  assert.match(dialog.content, /1 facility installed there goes back to the acquired facilities/);
  assert.match(dialog.content, /0 hirelings stationed there are unassigned/);
  assert.match(dialog.content, /1 decoration placed there goes back to the acquired decorations/);
  assert.match(dialog.content, /shared Guildhall, other rooms and Alice&#39;s character are not changed/);
  assert.equal(writes.length, 0); assert.ok(read().core.headquarters_states[0].rooms.some(r => r.key === AR));
  answer = 'confirm'; await click(a, {action: 'remove-room'});
  assert.ok(!read().core.headquarters_states[0].rooms.some(r => r.key === AR)); assert.equal(read().personal_layouts[AR], undefined);
  assert.ok(read().inventory.some(c => c.key === 'study_a')); assert.match(infos[0], /Removed Alice's room/);
  // Nothing left to remove: the shared Guildhall can never be chosen.
  a.selectedRoom = 'common'; await click(a, {action: 'remove-room'});
  assert.match(warnings[0], /personal room/); assert.equal(dialog, null);
  // The room comes back with the existing mechanism.
  await click(a, {action: 'add-rooms'});
  assert.ok(read().core.headquarters_states[0].rooms.some(r => r.owner_user_id === 'alice'));
});

test('docs and Help mention the new actions; no status labels', () => {
  const code = readFileSync(new URL('../js/main.mjs', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  for (const needle of ['Update definitions from a file…', 'Remove personal room…', 'Suggested costs']) assert.ok(code.includes(needle), needle);
  for (const needle of ['gm_notes', 'Update definitions from a file', 'Remove personal room', 'upkeep_gp']) assert.ok(readme.includes(needle), needle);
});
