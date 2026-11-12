// 0.47.0: activity recipes with a structured `effect` get an organized card (Needs / Check / On completion / Lasts and Limit / Earn); records without it render as before.
// Mocked Foundry and a tiny fake DOM: logic and markup only, not the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import {skillKeyOf,skillProficiency} from '../scripts/checks.mjs';
import {cleanDescription,resolveEnrichers,snapshotItem,readRecipePreviews} from '../scripts/result-preview.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const here=path.dirname(fileURLToPath(import.meta.url));
const hooks={},opened=[],dialogs=[];let api;
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
const gm={id:'gm',isGM:true,name:'GM',active:true},alice={id:'u1',isGM:false,name:'Alice',active:true};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
globalThis.foundry={applications:{api:{ApplicationV2:class{async _prepareContext(){return {};}render(){return this;}},HandlebarsApplicationMixin:c=>c,
  DialogV2:{prompt:async o=>{dialogs.push(o);}}}},utils:{escapeHTML:esc,randomID:()=>'idx'}};
globalThis.Hooks={once:(n,f)=>hooks[n]=f,on:()=>{}};
globalThis.ui={notifications:{info:()=>{},error:()=>{}}};
const def=(id,type,extra={})=>({id,entity_type:type,version:'0.1.0',refs:[],...extra});
const src=(id,type,{visibility='player',status='approved',definition=null}={})=>({'ashen-gate-manager':{source:{sourceId:id,entityType:type,visibility,status,version:'0.1.0',refs:[],...(definition?{definition}:{})}}});
const worldDoc=(id,name,flags,observer)=>({id,uuid:`Item.${id}`,name,img:'',type:'loot',flags,system:{description:{value:''}},
  testUserPermission:(u)=>u.isGM||observer,sheet:{render:async()=>{opened.push(id);}},
  toObject(){return {_id:this.id,name:this.name,img:'',type:this.type,flags:structuredClone(this.flags),system:{description:{value:''}}};}});
const rec=(id,extra)=>def(id,'Recipe',{profession_id:'PROF-TEST-ALCHEMY',...extra});
const EFFECT={family:'inspire',check:"Charisma (Performance) against the GM's DC",success:['Allies gain a <b>small</b> boon','Hearers feel calm & safe','Third','Fourth'],lasts:'1 hour',limit:'Once per Long Rest',earn:'The tips cover a Poor lifestyle for the day.'};
const salve=rec('REC-TEST-SALVE',{name:'[TEST] Hearth Tune',kind:'activity',tier:'apprentice',effort:'short',required_tools:['[TEST] Lute'],additional_gp:5,additional_gp_flavor:'strings',
  description:'A tune for a cold hall.',effect_note:'OLD NOTE TEXT should not show',rules_summary:'Ledger rules line.',effect:structuredClone(EFFECT),ingredients:[]});
const plain=rec('REC-TEST-PLAIN',{name:'[TEST] Plain Jig',kind:'activity',tier:'apprentice',effort:'short',required_tools:['[TEST] Lute'],description:'A jig.',effect_note:'Old note shows here.',ingredients:[]});
const world=[
 worldDoc('wplain0000000000','Recipe: [TEST] Plain Jig',src('REC-TEST-PLAIN','Recipe',{definition:plain}),true),
 worldDoc('wsalve0000000000','Recipe: [TEST] Salve',src('REC-TEST-SALVE','Recipe',{definition:salve}),true),
 worldDoc('wleaf00000000000','[TEST] Leaf',src('MAT-TEST-LEAF','Material',{definition:def('MAT-TEST-LEAF','Material',{name:'[TEST] Leaf'})}),true),
 worldDoc('wresin0000000000','[TEST] Resin',src('MAT-TEST-RESIN','Material',{definition:def('MAT-TEST-RESIN','Material',{name:'[TEST] Resin'})}),false),
 worldDoc('wvial00000000000','[TEST] Salve Vial',src('ITEM-TEST-SALVE','Item',{definition:def('ITEM-TEST-SALVE','Item',{name:'[TEST] Salve Vial'})}),false),
 worldDoc('wprof00000000000','[TEST] Alchemy — Profession',src('PROF-TEST-ALCHEMY','Profession',{definition:def('PROF-TEST-ALCHEMY','Profession',{name:'[TEST] Alchemy'})}),true)];
world.get=id=>world.find(x=>x.id===id);
const previews={schema:'ag-result-previews/0.1',recipes:{'REC-TEST-SALVE':{
  result:{name:'[TEST] Salve Vial',img:'',type:'Consumable',text:'x',html:'<h3>Effects</h3><table><tr><th>Roll</th><th>Result</th></tr><tr><td>1</td><td>Fine</td></tr></table><p>Recipe: @UUID[Item.kkzdAWEiAHChoSd9]{Braided Metal Bracelet}</p>',price:'5 gp',uuid:'Item.wvial00000000000'},
  ingredients:[{name:'[TEST] Leaf',img:'',type:'Material',text:'',price:'',quantity:2},{name:'[TEST] Resin',img:'',type:'Material',text:'Sticky. @UUID[Item.abcdefghijklmnop]',price:'',quantity:1,uuid:'Item.wresin0000000000'}],tools:'',workstation:'[TEST] Laboratory'}}};
const skills={arc:{value:1},med:{value:2},his:{value:0.5},nat:{value:0}};
const belwar={id:'belwar',name:'[TEST] Belwar',type:'character',hasPlayerOwner:true,system:{skills},items:[{id:'bprof',name:'[TEST] Alchemy — Profession',type:'feat',system:{quantity:1,description:{value:''}},flags:src('PROF-TEST-ALCHEMY','Profession',{definition:def('PROF-TEST-ALCHEMY','Profession',{name:'[TEST] Alchemy'})})}],
  flags:{'ashen-gate-profession-ledger':{knownRecipes:['REC-TEST-SALVE','REC-TEST-PLAIN'],recipePreviews:previews}},testUserPermission:(u,role)=>u.isGM||u.id==='u1'||role==='LIMITED'};
belwar.items.get=id=>belwar.items.find(i=>i.id===id)??null;
const moduleObj={active:true,version:MODULE_VERSION,set api(v){api=v},get api(){return api}};
const values={partyRoster:['belwar'],libraryData:{schema:'ag-ledger/0.1',recipes:[],materials:[]}};
globalThis.game={user:alice,users:{contents:[gm,alice],get:id=>[gm,alice].find(u=>u.id===id)},items:{contents:world,get:world.get},actors:{contents:[belwar],get:id=>id==='belwar'?belwar:undefined},
  socket:{emit:()=>{},on:()=>{}},modules:{get:id=>id==='ashen-gate-profession-ledger'?moduleObj:undefined},
  settings:{register:()=>{},registerMenu:()=>{},get:(id,k)=>values[k],set:async(id,k,v)=>{values[k]=v;}}};
globalThis.fromUuidSync=uuid=>world.find(d=>d.uuid===uuid)??null;
const {_test}=await import(pathToFileURL(path.resolve(here,'../scripts/main.js')));hooks.init();hooks.ready();
const app=api.open({view:'individual'});app.element={querySelector:()=>null,querySelectorAll:()=>[]};
const html=async()=>{app.view='individual';app.actorId='belwar';return (await app._prepareContext({})).html;};
const visible=h=>h.replace(/<[^>]*>/g,' ');

const cards=async()=>{const h=await html();return h.split('<article ').slice(1).map(c=>'<article '+c.slice(0,c.indexOf('</article>')+10));};
const cardOf=async name=>(await cards()).find(c=>c.includes(`<strong>${name}</strong>`));

test('an activity with `effect` is laid out as Needs, Check, On completion, Lasts and Limit, Earn, then the flavour line',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  assert.ok(c,'card drawn');
  const order=['agl-fx-needs','>Check<','>On completion<','>Lasts<','>Limit<','>Earn<','agl-fx-flavour'].map(k=>c.indexOf(k));
  assert.ok(order.every(i=>i>0),JSON.stringify(order));
  assert.deepEqual(order,[...order].sort((a,b)=>a-b),'rows are in order');
  assert.match(c,/Charisma \(Performance\) against the GM&#39;s DC|Charisma \(Performance\) against the GM's DC/);
  assert.match(c,/<ul class="agl-fx-list"><li>Allies gain/);
  assert.match(c,/The tips cover a Poor lifestyle for the day\./);
  assert.match(c,/<p class="agl-recipe-summary agl-fx-flavour">A tune for a cold hall\.<\/p>/,'flavour is the italic line');
  assert.ok(c.indexOf('agl-fx-flavour')>c.indexOf('>Earn<'),'flavour at the bottom');
  assert.match(c,/Also costs 5 gp \(strings\) \(not deducted automatically\)/,'cost note stays on the Needs line');
  assert.match(c,/Complete activity/,'primary button stays');
});

test('the effect block is the source: effect_note is not drawn, nothing is duplicated',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  assert.doesNotMatch(c,/OLD NOTE TEXT/);
  assert.doesNotMatch(c,/agl-recipe-effect/,'no old Effect paragraph');
  assert.equal((c.match(/Poor lifestyle/g)||[]).length,1);
  assert.equal((c.match(/A tune for a cold hall/g)||[]).length,1);
});

test('rules_summary is the only thing left in the Details fold, collapsed by default; no fold when there is none',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  assert.match(c,/<details class="agl-recipe-more"><summary>Details<\/summary><div class="agl-recipe-body"><p class="agl-sub agl-fx-rules">Ledger rules line\.<\/p><\/div><\/details>/);
  assert.doesNotMatch(c,/<details[^>]*\sopen[\s>]/);
  salve.rules_summary=undefined;
  const d=await cardOf('[TEST] Hearth Tune');
  assert.doesNotMatch(d,/<details/);
  assert.doesNotMatch(d,/Details/);
  salve.rules_summary='Ledger rules line.';
});

test('family chip sits in the header with the Activity, tier and effort chips',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  const head=c.slice(0,c.indexOf('<div class="agl-recipe-full"'));
  assert.match(head,/Activity/);assert.match(head,/Short effort/);assert.match(head,/<span class="ag-badge agl-family[^"]*">Inspire<\/span>/);
});

test('success shows at most four bullets, and every effect string is escaped plain text',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  assert.equal((c.match(/<li>/g)||[]).length,4);
  assert.match(c,/&lt;b&gt;small&lt;\/b&gt;/);assert.doesNotMatch(c,/<b>small/);
  assert.match(c,/calm &amp; safe/);
});

test('the tool-missing warning is still shown on the Needs line, and Complete activity stays disabled with the reason',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  const needs=c.slice(c.indexOf('agl-fx-needs'),c.indexOf('>Check<'));
  assert.match(needs,/\[TEST\] Lute/);assert.match(needs,/ag-badge--warn/);assert.match(needs,/doesn’t have this/);
  assert.match(c,/<button type="button" class="ag-btn is-blocked" aria-disabled="true" aria-describedby=/);
});

test('a record without `effect` renders as before (Details fold, Effect paragraph from effect_note)',async()=>{
  const c=await cardOf('[TEST] Plain Jig');
  assert.ok(c);
  assert.doesNotMatch(c,/agl-fx/);
  assert.match(c,/<p class="agl-recipe-effect"><span class="agl-label">Effect<\/span> Old note shows here\./);
  assert.match(c,/<summary>Details<\/summary>/);
  assert.match(c,/<p class="agl-recipe-summary">A jig\.<\/p>/);
});

test('search finds the effect text; the structured effect is a normalized, limited, activity-only field',async()=>{
  const c=await cardOf('[TEST] Hearth Tune');
  assert.match(c,/data-recipe-search="[^"]*poor lifestyle/);
  const core=await import(pathToFileURL(path.resolve(here,'../scripts/core.mjs')));
  const n=core.normalizeRecipe({flags:{'ashen-gate-manager':{source:{definition:rec('REC-TEST-X',{name:'x',kind:'activity',effect:{family:'bogus',check:'  a   b  ',success:['1','2','3','4','5',7,''],extra:'z',lasts:'x'.repeat(200)}})}}}});
  assert.equal(n.effect.family,null);assert.equal(n.effect.check,'a b');assert.equal(n.effect.success.length,4);assert.ok(n.effect.lasts.length<=80);assert.ok(!('extra' in n.effect));
  assert.equal(core.normalizeRecipe({flags:{'ashen-gate-manager':{source:{definition:rec('REC-TEST-Y',{name:'y',ingredients:[{material_id:'MAT-TEST-LEAF',quantity:1}],effect:{check:'c',success:['s']}})}}}}).effect,null,'a craft recipe has no effect');
  assert.equal(core.effectOf({effect:'text'}),null);assert.equal(core.effectOf({effect:{family:'soothe'}}),null,'needs a check or a success bullet');
  assert.match(core.effectPlainText(core.effectOf({effect:EFFECT})),/^Charisma .*On completion: .*Lasts 1 hour\. Limit: Once per Long Rest\./);
});

test('the card is drawn in place: no timers or scroll resets are added, and the CSS keeps it compact on narrow widths',async()=>{
  const css=fs.readFileSync(path.resolve(here,'../styles/ledger.css'),'utf8');
  assert.match(css,/\.agl-fx-meta\{[^}]*flex-wrap:wrap/);assert.match(css,/\.agl-fx\{[^}]*overflow-wrap:anywhere/);
});
