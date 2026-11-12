// Player Help leaves out everything GM-only; the GM's Help has it. Mocked Foundry (same setup as ui-pass.test.mjs):
// proves the text Renown builds for each role, not the live Foundry dialog.
import test from 'node:test';
import assert from 'node:assert/strict';
const hooks=new Map(),socketHandlers=new Map();
globalThis.Hooks={on:(name,fn)=>hooks.set(name,fn),once:(name,fn)=>hooks.set(name,fn)};
globalThis.HTMLElement=class{};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0,OBSERVER:2,OWNER:3}};
class V2{constructor(options={}){this.options=options;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;return this;}async _prepareContext(){return{};}async _onRender(){}}
const dialogs=[];
const DialogV2={wait:async o=>{dialogs.push(o);return o.buttons?.[0]?.callback?.({},{form:{elements:[]}});},prompt:async o=>{dialogs.push(o);}};
let ctr=1;
globalThis.foundry={applications:{api:{ApplicationV2:V2,HandlebarsApplicationMixin:C=>C,DialogV2}},utils:{randomID:()=>String(ctr++).padStart(24,'A')}};
const journal=[];journal.get=id=>journal.find(d=>d.id===id);
const folders=[];
globalThis.Folder={create:async data=>{const f={id:'F'+(folders.length+1),name:data.name,type:data.type,flags:structuredClone(data.flags??{}),getFlag(mod,key){return this.flags[mod]?.[key]}};folders.push(f);return f;}};
let count=0;
globalThis.JournalEntry={create:async data=>{const doc={id:'J'+(++count),name:data.name,folder:data.folder??null,flags:structuredClone(data.flags??{}),ownership:structuredClone(data.ownership??{default:0}),
  getFlag(m,k){return this.flags[m]?.[k]},async setFlag(m,k,v){(this.flags[m]??={})[k]=structuredClone(v);return this;},async update(){return this;},
  testUserPermission(user,level){return Boolean(user.isGM||(this.ownership[user.id]??this.ownership.default)>=level);}};journal.push(doc);return doc;},updateDocuments:async rows=>rows};
const gm={id:'gm',name:'GM',isGM:true,active:true},p1={id:'p1',name:'Player One',isGM:false,active:true};
const users=[gm,p1];users.get=id=>users.find(x=>x.id===id);
const actor1={id:'A1',name:'[TEST] Hero',type:'character',ownership:{p1:3},items:[],testUserPermission(user,level){return user.isGM||this.ownership[user.id]>=level;}};
const actors=[actor1];actors.get=id=>actors.find(x=>x.id===id);
const settings={};
const mod={api:null,version:'9.9.9'};
globalThis.game={user:gm,users,actors,journal,folders,modules:{get:()=>mod},settings:{register:(m,key,v)=>{settings[key]=v.default;},get:(m,key)=>settings[key],set:async(m,key,v)=>{settings[key]=v;}},socket:{on:(id,fn)=>socketHandlers.set(id,fn),emit:()=>{}}};
globalThis.ui={actors:{},notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
await import('../scripts/module.mjs');hooks.get('init')();hooks.get('ready')();
await new Promise(r=>setTimeout(r,30));

// Each role opens the window and clicks Help in it.
async function helpAs(user){
  game.user=user;
  const app=mod.api.open(),actions=app.constructor.DEFAULT_OPTIONS.actions;
  dialogs.length=0;await actions.help.call(app,{},{dataset:{action:'help'}});
  assert.equal(dialogs.length,1);assert.equal(dialogs[0].window.title,'Renown Help');
  return dialogs[0].content;
}
const playerHelp=await helpAs(p1),gmHelp=await helpAs(gm);

// GM-only sections and steps, by the labels the GM sees: the Factions, Requests and GM Setup tabs, the GM lines and the GM's buttons.
const GM_ONLY=[
  /\(GM\)/,/GM Setup/,/<strong>GM:<\/strong>/,
  /<h3>Factions \(GM\): edit a faction or deity<\/h3>/,/<h3>Manage access \(GM\)<\/h3>/,/<h3>Folders and import \(GM\)<\/h3>/,
  /<h3>Related factions and deities \(GM\)<\/h3>/,/<h3>Requests \(GM\)<\/h3>/,/<h3>GM Setup<\/h3>/,
  /Manage access/,/Manage folders/,/Import…/,/New faction/,/New deity/,/Edit deity/,/Break Vow…/,/Recruit …/,/Show to …/,/Set selected to…/,/Apply to selected/,
  /Reveal to everyone/,/Hide from everyone/,/Flavor when locked/,/knock-on damping/,/Players can open Renown/,/Locked ranks/,/Developer Tools/,/demo factions/,/Undo…/,
];

test('player Help leaves out every GM-only section, step and button',()=>{
  for(const re of GM_ONLY)assert.doesNotMatch(playerHelp,re,`player Help must not carry ${re}`);
});

test('player Help keeps the player steps',()=>{
  for(const re of [/<h3>Group and Character<\/h3>/,/<h3>Known and recruited<\/h3>/,/<h3>Pantheon<\/h3>/,/<h3>Swear a Vow<\/h3>/,
    /Share with party/,/Claim reward/,/Request service/,/Swear Vow/,/Invoke your Vow/])
    assert.match(playerHelp,re);
});

test('GM Help has the GM sections, steps and buttons, and not the player-only steps',()=>{
  for(const re of GM_ONLY)assert.match(gmHelp,re,`GM Help should carry ${re}`);
  assert.doesNotMatch(gmHelp,/Share with party|Claim reward/);
});
