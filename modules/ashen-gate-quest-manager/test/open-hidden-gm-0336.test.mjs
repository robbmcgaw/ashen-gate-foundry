// 0.33.6 openObjective: a GM opens any quest (a Hidden one in the Quests tab); a player never gets a hidden quest. Mocked Foundry only.
// Mocked Foundry only: it proves what is stored, who can read it and what the actions do; it does not prove the live Forge windows.
import test from 'node:test';import assert from 'node:assert/strict';
import {MOD} from '../scripts/core.mjs';

const once=new Map(),hooks=new Map(),notes=[],dialogs=[];let answer='confirm';
globalThis.Hooks={once:(e,fn)=>once.set(e,fn),on:(e,fn)=>hooks.set(e,[...(hooks.get(e)??[]),fn]),off:()=>{}};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(o){this.options=o;}async render(){this.rendered=true;this.lastHTML=await this._renderHTML();return this.lastHTML;}async close(){this.rendered=false;}},
  DialogV2:{prompt:async o=>{dialogs.push(o);return null;},wait:async o=>{dialogs.push(o);return (o.buttons.find(b=>b.action===answer)??o.buttons[0]).callback();}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},alice={id:'alice',name:'Alice',isGM:false,active:true},bob={id:'bob',name:'Bob',isGM:false,active:true},tess={id:'tess',name:'Tess',isGM:false,active:true};
const users=[gm,alice,bob,tess];users.get=id=>users.find(u=>u.id===id);
const flagStore={};
for(const u of users){flagStore[u.id]={};u.getFlag=(m,k)=>m===MOD?structuredClone(flagStore[u.id][k]):undefined;u.setFlag=async(m,k,v)=>{if(u.failFlag===k)throw new Error('flag write failed');flagStore[u.id][k]=structuredClone(v);};}
const KEY='ashen-gate-manager.testPlayers';let testPlayers=[];
const settings={playerAccessEnabled:true,compendiumPackIds:'',openForPlayers:false,nextSessionNumber:1,boardTags:[]};
const LEVELS={NONE:0,LIMITED:1,OBSERVER:2,OWNER:3};
const permits=(own,u,l)=>u.isGM||(own[u.id]??own.default??0)>=LEVELS[l];
const journal=[];let seq=0;
const doc=data=>{const d={id:`J${++seq}`.padEnd(16,'0'),...structuredClone(data),getFlag(m,k){return this.flags?.[m]?.[k];},testUserPermission(u,l){return permits(this.ownership??{default:0},u,l);},
 async update(change){for(const [k,v] of Object.entries(change)){if(k==='text.content')this.text.content=v;else if(k.startsWith('flags.')){const [,m,key]=k.split('.');this.flags[m][key]=structuredClone(v);}else this[k]=v;}},
 async delete(){journal.splice(journal.indexOf(this),1);}};
 d.pages=(data.pages??[]).map(p=>({...structuredClone(p),async update(c){if('text.content' in c)this.text.content=c['text.content'];}}));return d;};
globalThis.JournalEntry={create:async data=>{const d=doc(data);journal.push(d);return d;}};
globalThis.Folder={create:async data=>({id:`f-${data.name}`,...data})};
const module={active:true,api:null},manager={id:'ashen-gate-manager',active:true};
const actors=[];actors.get=()=>null;
globalThis.game={user:gm,users,settings:{settings:new Map([[KEY,{}]]),register:()=>{},get:(m,k)=>m==='ashen-gate-manager'&&k==='testPlayers'?testPlayers:settings[k],set:async(m,k,v)=>{settings[k]=v;}},journal,actors,items:[],folders:[],
 modules:{get:id=>id===MOD?module:id==='ashen-gate-manager'?manager:null},socket:{emit(){},on(){}}};
globalThis.document={querySelectorAll:()=>[],querySelector:()=>null};
globalThis.ui={actors:{element:null},notifications:{info:m=>notes.push(['info',m]),warn:m=>notes.push(['warn',m]),error:m=>notes.push(['error',m])}};
console.error=()=>{};console.warn=()=>{};
await import('../scripts/main.mjs');
once.get('init')();once.get('ready')();
const api=module.api;
const SECRET='[TEST] SECRET objective: the baker is the Ember King';
const rec=(id,name,o={})=>({id,entity_type:'Objective',objective_kind:id.startsWith('ORDER')?'work_order':'quest',status:'approved',version:'1',provenance:{sources:['[TEST]']},visibility:'reveal_gated',refs:[],name,
 public_summary:`[TEST] public text of ${name}`,source:{description:'[TEST] GM issuer note'},objectives:[{key:'a',goal:SECRET,visibility:'gm'},{key:'b',goal:'[TEST] Visible step',visibility:'player'}],locations:[],parameters:{},
 outcomes:{description:'[TEST] 500 gp secret purse'},...(id.startsWith('ORDER')?{work_order_domain:'crafting'}:{}),...o});
await api.importQuests({records:[rec('QUEST-TEST-CINDER','[TEST] Cinder Hunt'),rec('ORDER-TEST-LANTERNS','[TEST] Lantern Order'),rec('QUEST-TEST-QUIET','[TEST] Quiet job'),rec('QUEST-TEST-DRAFT','[TEST] Draft',{status:'draft'})]});
await api.setGMState('QUEST-TEST-CINDER',{status:'Available'});                 // hidden: reveal-gated and not revealed
await api.setGMState('ORDER-TEST-LANTERNS',{status:'Active',revealed:true});
await api.setGMState('QUEST-TEST-QUIET',{status:'Active',revealed:true,gmNotes:'[TEST] GM NOTE'});
const cardDocs=()=>journal.filter(j=>j.getFlag(MOD,'boardCard')===true);
const as=u=>{game.user=u;};

test('GM opens a Hidden quest (no player view yet) in the Quests tab with it selected',async()=>{
 as(gm);
 assert.equal(journal.filter(j=>j.getFlag(MOD,'public')===true&&j.getFlag(MOD,'view')?.id==='QUEST-TEST-CINDER').length,0,'the hidden quest has no player view');
 const r=await api.openObjective('QUEST-TEST-CINDER');
 assert.deepEqual(r,{status:'opened'});
 const app=await api.open();
 assert.equal(app.tab,'quests');assert.equal(app.gmId,'QUEST-TEST-CINDER');
});
test('GM opening a visible quest still goes to the Party tab',async()=>{
 as(gm);
 assert.deepEqual(await api.openObjective('QUEST-TEST-QUIET'),{status:'opened'});
 const app=await api.open();assert.equal(app.tab,'party');assert.equal(app.selectedId,'QUEST-TEST-QUIET');
});
test('GM asking for an id that does not exist still gets not_found',async()=>{
 as(gm);assert.deepEqual(await api.openObjective('QUEST-TEST-NOPE'),{status:'not_found'});
});
test('a player never opens a Hidden quest: not_found, and nothing GM-side is selected',async()=>{
 as(gm);const app=await api.open();app.gmId=null;app.tab='party';
 as(alice);
 assert.deepEqual(await api.openObjective('QUEST-TEST-CINDER'),{status:'not_found'});
 assert.equal(app.gmId,null);assert.equal(app.tab,'party');
 assert.deepEqual(await api.openObjective('QUEST-TEST-DRAFT'),{status:'not_found'},'a draft is not shown either');
});
test('a player still opens a quest revealed to them',async()=>{
 as(alice);assert.deepEqual(await api.openObjective('QUEST-TEST-QUIET'),{status:'opened'});
});
