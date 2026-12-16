// 0.84.0 GM Setup > Player screen and the "Tabs players keep" checklist: policy, migration from the three old settings, live
// application for players (GM exempt), presets, no gap, Help and wiring. Mocked Foundry: proves logic and wiring, not the live V14 sidebar.
import test from 'node:test';
import {withoutDock} from './helpers-dock.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppearanceController,registerAppearanceSettings,PLAYER_TABS_KEY,HIDE_JOURNALS_KEY,HIDE_COMPENDIUMS_KEY,CHAT_ONLY_KEY} from '../scripts/appearance.js';
import {CORE_TAB_IDS,EVERYTHING,cleanPolicy,parseStoredPolicy,serializePolicy,tabKept,isEverything,presetPolicy,presetOf,policyFromChecklist,policyFromLegacy,samePolicy,checklistRows,summarizeRows} from '../scripts/sidebar-policy.js';
import {readGmSetupForm,saveGmSetup,readTabChecklist,applyTabPreset,describeTabChoice} from '../scripts/gm-setup.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const player={user:{isGM:false}},gm={user:{isGM:true}};
function world({isGM=true,values={}}={}){
  const store=new Map(Object.entries(values)),writes=[];
  const c=createAppearanceController({currentUser:()=>({id:'u',isGM}),getSetting:k=>k==='worldSkin'?'ag-tiles':store.get(k),
    setSetting:async(k,v)=>{writes.push([k,v]);store.set(k,v);}});
  return {c,store,writes};
}
const hiddenOf=(policy,ids=[...CORE_TAB_IDS,'modtab'])=>ids.filter(id=>!tabKept(policy,id));

// ---------- policy
test('policy: Chat is always kept, listed tabs follow the ticks, unlisted tabs follow "others"',()=>{
  assert.equal(tabKept(EVERYTHING,'anything'),true);
  const p=cleanPolicy({keep:['items'],hide:['chat','journal'],others:'hide'});
  assert.equal(tabKept(p,'chat'),true,'Chat cannot be hidden');assert.equal(tabKept(p,'journal'),false);assert.equal(tabKept(p,'items'),true);assert.equal(tabKept(p,'modtab'),false);
  assert.equal(tabKept(cleanPolicy({keep:['x'],hide:['x']}),'x'),false,'hide wins when an id is in both');
  assert.deepEqual(cleanPolicy(null),{keep:[],hide:[],others:'keep'});assert.deepEqual(cleanPolicy({others:'weird'}).others,'keep');
});
test('policy: stored text parses defensively; unset or broken means "not set"',()=>{
  for(const bad of [undefined,null,'','   ','{','[]','7','"x"'])assert.equal(parseStoredPolicy(bad),null,String(bad));
  const text=serializePolicy({keep:['chat','items'],hide:['journal'],others:'keep'});
  assert.deepEqual(parseStoredPolicy(text),{keep:['chat','items'],hide:['journal'],others:'keep'});
  assert.deepEqual(parseStoredPolicy(parseStoredPolicy(text)),parseStoredPolicy(text));
});
test('presets: Everything keeps every tab, Chat only keeps Chat and hides tabs added later',()=>{
  const all=presetPolicy('everything'),chat=presetPolicy('chat');
  assert.deepEqual(hiddenOf(all),[]);assert.ok(isEverything(all));assert.equal(presetOf(all),'everything');
  assert.deepEqual(hiddenOf(chat),[...CORE_TAB_IDS.filter(t=>t!=='chat'),'modtab']);assert.equal(presetOf(chat),'chat');assert.equal(chat.others,'hide');
  assert.equal(presetOf(policyFromChecklist(CORE_TAB_IDS,['chat','items'])),'custom');
  const listed=[...CORE_TAB_IDS,'modtab'];assert.deepEqual(hiddenOf(presetPolicy('chat',listed)),hiddenOf(chat));
  assert.equal(summarizeRows(checklistRows(all)),'Players keep: Everything.');assert.equal(summarizeRows(checklistRows(chat)),'Players keep: Chat only.');
  assert.equal(summarizeRows(checklistRows(policyFromChecklist(CORE_TAB_IDS,['items','actors']))),'Players keep 3 of 13 tabs.');
});
test('checklist rows: core tabs in sidebar order, then added tabs; Chat locked and kept; labels are plain words',()=>{
  const rows=checklistRows(presetPolicy('chat'),[{id:'modtab',label:'Quests'},{id:'items',label:'dup'},{id:'x',label:''}]);
  assert.deepEqual(rows.map(r=>r.id),[...CORE_TAB_IDS,'modtab','x']);
  assert.deepEqual(rows.filter(r=>r.kept).map(r=>r.id),['chat']);assert.equal(rows[0].locked,true);
  assert.deepEqual(['Chat','Combat','Scenes','Placeables','Actors','Items','Journals','Tables','Cards','Macros','Playlists','Compendiums','Settings'],rows.slice(0,13).map(r=>r.label));
  assert.equal(rows.at(-1).label,'Added tab');
  for(const r of rows)assert.doesNotMatch(`${r.label} ${r.note}`,/[a-z]+_[a-z]+|\b(alpha|beta|new)\b/i);
});

// ---------- migration: every old combination -> the expected checklist
const COMBOS=[];for(const chat of [false,true])for(const journal of [false,true])for(const compendium of [false,true])COMBOS.push({chat,journal,compendium});
test('legacy mapping: all 8 old combinations give the expected hidden tabs',()=>{
  for(const {chat,journal,compendium} of COMBOS){
    const p=policyFromLegacy({chatOnlySidebar:chat,hideJournalsTab:journal,hideCompendiumsTab:compendium});
    const expected=chat?[...CORE_TAB_IDS.filter(t=>t!=='chat'),'modtab']:[journal&&'journal',compendium&&'compendium'].filter(Boolean);
    assert.deepEqual(hiddenOf(p).sort(),expected.sort(),JSON.stringify({chat,journal,compendium}));
    assert.equal(tabKept(p,'chat'),true);
  }
});
test('migration: GM client copies the old settings once, writes only the checklist, and repeating changes nothing',async()=>{
  for(const {chat,journal,compendium} of COMBOS){
    const values={[CHAT_ONLY_KEY]:chat,[HIDE_JOURNALS_KEY]:journal,[HIDE_COMPENDIUMS_KEY]:compendium};
    const w=world({values}),before=hiddenOf(w.c.getState().playerSidebarTabs);
    const expected=hiddenOf(policyFromLegacy({chatOnlySidebar:chat,hideJournalsTab:journal,hideCompendiumsTab:compendium}));
    assert.deepEqual(before,expected,'before migration the old keys are the fallback');assert.equal(w.c.getState().playerSidebarTabsSaved,false);
    const out=await w.c.migrateSidebarTabs();
    const anything=chat||journal||compendium;
    assert.equal(out.migrated,anything,JSON.stringify({chat,journal,compendium}));
    assert.deepEqual(w.writes.map(x=>x[0]),anything?[PLAYER_TABS_KEY]:[],'only the checklist is ever written');
    assert.deepEqual(hiddenOf(w.c.getState().playerSidebarTabs),expected,'same result after migration');
    assert.equal(w.c.getState().playerSidebarTabsSaved,anything);
    for(const k of Object.keys(values))assert.equal(w.store.get(k),values[k],'old key untouched');
    const again=await w.c.migrateSidebarTabs();assert.equal(again.migrated,false);assert.equal(w.writes.length,anything?1:0,'idempotent');
  }
});
test('migration: once the checklist is saved the old keys are ignored; players and bad stored text are handled',async()=>{
  const saved=serializePolicy(presetPolicy('everything'));
  const w=world({values:{[CHAT_ONLY_KEY]:true,[PLAYER_TABS_KEY]:saved}});
  assert.deepEqual(hiddenOf(w.c.getState().playerSidebarTabs),[],'saved checklist wins over a stale old key');
  assert.deepEqual(await w.c.migrateSidebarTabs(),{migrated:false,reason:'already-saved'});assert.deepEqual(w.writes,[]);
  const p=world({isGM:false,values:{[HIDE_JOURNALS_KEY]:true}});
  assert.deepEqual(hiddenOf(p.c.getState().playerSidebarTabs),['journal'],'a player reads the fallback and sees no change');
  assert.deepEqual(await p.c.migrateSidebarTabs(),{migrated:false,reason:'not-gm'});assert.deepEqual(p.writes,[]);
  const bad=world({values:{[PLAYER_TABS_KEY]:'{oops',[HIDE_COMPENDIUMS_KEY]:true}});
  assert.deepEqual(hiddenOf(bad.c.getState().playerSidebarTabs),['compendium'],'unreadable text counts as not set');
  assert.equal((await bad.c.migrateSidebarTabs()).migrated,true);assert.deepEqual(JSON.parse(bad.store.get(PLAYER_TABS_KEY)).hide,['compendium']);
});
test('controller: GM sets the checklist, players are refused in the data layer, changes notify live',async()=>{
  const g=world(),chat=presetPolicy('chat');
  await g.c.setPlayerSidebarTabs(chat);assert.deepEqual(g.writes.map(x=>x[0]),[PLAYER_TABS_KEY]);assert.equal(presetOf(g.c.getState().playerSidebarTabs),'chat');
  const p=world({isGM:false});await assert.rejects(()=>p.c.setPlayerSidebarTabs(chat),/Only GMs/);assert.deepEqual(p.writes,[]);
  const seen=[];p.c.subscribe(s=>seen.push(presetOf(s.playerSidebarTabs)));p.c.noteChange(PLAYER_TABS_KEY,serializePolicy(chat));assert.deepEqual(seen,['chat']);
  p.c.noteChange(PLAYER_TABS_KEY,undefined);assert.equal(presetOf(p.c.getState().playerSidebarTabs),'everything');
});
test('settings: the checklist is a hidden, restricted world string; the three old keys stay registered and hidden',()=>{
  const reg=[];registerAppearanceSettings({game:{settings:{register:(n,k,v)=>reg.push({k,v})}},namespace:'m'});
  const s=reg.find(r=>r.k===PLAYER_TABS_KEY).v;
  assert.deepEqual([s.scope,s.config,s.restricted,s.type,s.default],['world',false,true,String,'']);
  for(const key of [HIDE_JOURNALS_KEY,HIDE_COMPENDIUMS_KEY,CHAT_ONLY_KEY]){const o=reg.find(r=>r.k===key).v;assert.deepEqual([o.scope,o.config,o.type,o.default],['world',false,Boolean,false],key);}
  assert.doesNotMatch(`${s.name} ${s.hint}`,/\b(new|beta|alpha|preview)\b|playerSidebarTabs/i);
});

// ---------- applying to the sidebar
const el=(extra={})=>{const styles=new Map();return {hidden:false,dataset:{},style:{setProperty:(k,v,pr)=>styles.set(k,[v,pr]),removeProperty:k=>styles.delete(k)},styles,...extra};};
function sidebarDom(extra=[],{coreHidden=[]}={}){
  const ids=[...CORE_TAB_IDS,...extra],tabs={};
  for(const id of ids){
    const li=el({closest:s=>s==='#sidebar-tabs'?{}:null}),button=el({dataset:{tab:id},getAttribute:n=>n==='aria-label'?`Label ${id}`:null,closest:s=>s==='#sidebar-tabs li'?li:null});
    const panel=el({closest:()=>null});if(coreHidden.includes(id))li.hidden=true;
    tabs[id]={li,button,panel};
  }
  const attrs=new Map(),classes=new Set();
  const body={classList:{toggle:(c,on)=>on?classes.add(c):classes.delete(c)},setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
  return {tabs,classes,attrs,doc:{body,querySelectorAll:sel=>{if(sel==='#sidebar-tabs [data-tab]')return ids.map(i=>tabs[i].button);const m=sel.match(/data-tab="(\w+)"/);return m&&tabs[m[1]]?[tabs[m[1]].button,tabs[m[1]].panel]:[];}}};
}
const hiddenTabs=d=>Object.entries(d.tabs).filter(([,t])=>t.li.hidden).map(([k])=>k);
const hiddenPanels=d=>Object.entries(d.tabs).filter(([,t])=>t.panel.hidden).map(([k])=>k);
const fixed=state=>{const subs=new Set();return {getState:()=>state,subscribe:fn=>{subs.add(fn);return()=>subs.delete(fn);},fire:()=>subs.forEach(f=>f()),set:s=>Object.assign(state,s)};};
function uiMock(active='combat'){const calls=[];const ui={calls,sidebar:{tabGroups:{primary:active},changeTab:(t,g)=>{calls.push(['changeTab',t,g]);ui.sidebar.tabGroups.primary=t;}}};return ui;}

test('save: writes the checklist only when the choice changed; GM only; plain wording',async()=>{
  const mk=(isGM,values={})=>{const w=world({isGM,values});return {...w,ctx:{game:{user:{isGM},settings:{get:()=>false}},moduleId:'m',codexAccessKey:'k',appearance:w.c}};};
  let t=mk(true);let out=await saveGmSetup({playerSidebarTabs:presetPolicy('chat')},t.ctx);
  assert.deepEqual(t.writes.map(x=>x[0]),[PLAYER_TABS_KEY]);assert.match(out.message,/players keep only the Chat tab/);
  await saveGmSetup({playerSidebarTabs:presetPolicy('chat')},t.ctx);assert.equal(t.writes.length,1,'unchanged: no second write');
  out=await saveGmSetup({playerSidebarTabs:presetPolicy('everything')},t.ctx);assert.equal(t.writes.length,2);assert.match(out.message,/players keep every sidebar tab/);
  t=mk(true);out=await saveGmSetup({playerSidebarTabs:presetPolicy('everything')},t.ctx);assert.deepEqual(t.writes,[],'Everything over an unset checklist is no change');
  t=mk(true,{[HIDE_JOURNALS_KEY]:true});await saveGmSetup({playerSidebarTabs:policyFromLegacy({hideJournalsTab:true})},t.ctx);
  assert.equal(t.writes.length,1,'same as the old setting but not yet saved: saved once, which completes the migration');assert.equal(t.c.getState().playerSidebarTabsSaved,true);
  t=mk(false);await assert.rejects(()=>saveGmSetup({playerSidebarTabs:presetPolicy('chat')},t.ctx),/Only the GM/);assert.deepEqual(t.writes,[]);
  assert.equal(samePolicy(policyFromLegacy({}),EVERYTHING),true);
});

// ---------- wiring
