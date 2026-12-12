/** 0.30.5: a player-view refresh asked for while one is running runs once more instead of being dropped, and a view that is already
 *  current is not rewritten. In-memory Foundry-shaped test: proves the logic, not live V14. */
import assert from 'node:assert/strict';
let checks=0;const test=(v,msg)=>{assert.ok(v,msg);checks++;};
const hooks=new Map();
globalThis.Hooks={on:(name,fn)=>hooks.set(name,fn),once:(name,fn)=>hooks.set(name,fn)};
globalThis.HTMLElement=class{};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0,OBSERVER:2,OWNER:3}};
class V2{async render(){this.rendered=true;return this;}async close(){this.rendered=false;return this;}async _prepareContext(){return{};}async _onRender(){}}
let ctr=1;
globalThis.foundry={applications:{api:{ApplicationV2:V2,HandlebarsApplicationMixin:C=>C}},utils:{randomID:()=>String(ctr++).padStart(24,'A')}};
const journal=[];journal.get=id=>journal.find(d=>d.id===id);
const folders=[];let folderCreates=0;
globalThis.Folder={create:async data=>{folderCreates++;const f={id:'F'+folderCreates,name:data.name,type:data.type,folder:data.folder??null,flags:structuredClone(data.flags??{}),getFlag(mod,key){return this.flags[mod]?.[key]}};folders.push(f);return f;}};
const ns='ashen-gate-factions';
let count=0,gate=null,viewWrites=0;
function makeDoc(data){const doc={id:'J'+(++count),name:data.name,folder:data.folder??null,flags:structuredClone(data.flags??{}),ownership:structuredClone(data.ownership??{default:0}),
  getFlag(mod,key){return this.flags[mod]?.[key]},
  async setFlag(mod,key,val){this.flags[mod]??={};this.flags[mod][key]=structuredClone(val);return this;},
  async update(p){if(this.flags[ns]?.playerView){viewWrites++;if(gate)await gate;}
    if(p.ownership)this.ownership=structuredClone(p.ownership);for(const [key,val] of Object.entries(p)){if(!key.startsWith('flags.'))continue;const [,mod,flag]=key.split('.');this.flags[mod]??={};this.flags[mod][flag]=structuredClone(val);}return this;},
  testUserPermission(user,level){return Boolean(user.isGM||(this.ownership[user.id]??this.ownership.default)>=level);}
};journal.push(doc);return doc;}
globalThis.JournalEntry={create:async x=>makeDoc(x)};
const gm={id:'gm',name:'GM',isGM:true,active:true},p1={id:'p1',name:'Player One',isGM:false,active:true},p2={id:'p2',name:'Player Two',isGM:false,active:false};
const users=[gm,p1,p2];users.get=id=>users.find(x=>x.id===id);
const actors=[];actors.get=()=>null;
const settings={};const mod={api:null};
globalThis.game={user:gm,users,actors,journal,folders,modules:{get:()=>mod},settings:{register:(m,key,v)=>{settings[key]=v.default;},get:(m,key)=>settings[key],set:async(m,key,v)=>settings[key]=v},socket:{on:()=>{},emit:()=>{}}};
globalThis.ui={actors:{},notifications:{info:()=>{},warn:()=>{},error:s=>{throw Error(s)}}};
globalThis.fromUuid=async()=>null;
await import('../scripts/module.mjs');hooks.get('init')();hooks.get('ready')();
await new Promise(r=>setTimeout(r,30));
const api=mod.api;
const label=u=>journal.find(d=>d.getFlag(ns,'playerView')?.user_id===u)?.getFlag(ns,'playerView')?.payload?.groupLabel;
await api.refreshPlayerViews();
test(label('p1')==='Group Renown'&&label('p2')==='Group Renown','both players have a view');

// Nothing changed: no view is rewritten.
viewWrites=0;await api.refreshPlayerViews();
test(viewWrites===0,'a current view is not rewritten');

// A second refresh asked for while the first waits on its first write is run once more, so the player processed first is not left stale.
let release;gate=new Promise(r=>release=r);viewWrites=0;
settings.groupNameEnabled=true;settings.groupName='Ash';
const first=api.refreshPlayerViews();
await new Promise(r=>setTimeout(r,5));
settings.groupName='Cinder';
const second=api.refreshPlayerViews();
const third=api.refreshPlayerViews();
gate=null;release();
await Promise.all([first,second,third]);
test(label('p1')==='Cinder Renown','the player processed first sees the later change');
test(label('p2')==='Cinder Renown','the offline player sees it too');
test(viewWrites===3,`first run writes both views, the follow-up rewrites only the stale one: ${viewWrites} view writes`);

// Afterwards a refresh runs normally again.
settings.groupName='Ember';await api.refreshPlayerViews();
test(label('p1')==='Ember Renown','later refreshes still run');
console.log(`reproject-queue-v0305: ${checks} checks passed`);
