import test from 'node:test';import assert from 'node:assert/strict';
// Skill Trees window: its own Unlock buttons (the panel, not the embed card), with mocked Foundry. Proves logic, not the live Forge window.
class FakeApplication {static DEFAULT_OPTIONS={};constructor(){this.rendered=false;}render(){this.rendered=true;return this;}async _prepareContext(){return {};}async _onRender(){}}
const oneTime=new Map(),saved=new Map(),notes=[];
globalThis.Hooks={once:(e,fn)=>oneTime.set(e,fn),on:()=>{}};
globalThis.foundry={applications:{api:{ApplicationV2:FakeApplication,HandlebarsApplicationMixin:B=>B,DialogV2:{confirm:async()=>true}}},utils:{escapeHTML:x=>x,randomID:()=>Math.random().toString(36).slice(2)}};
globalThis.document={documentElement:{dataset:{agSize:'comfortable'}},createElement:tag=>({tag,className:'',textContent:'',innerHTML:'',attrs:{},children:[],append(...c){this.children.push(...c);},setAttribute(k,v){this.attrs[k]=v;}})};
const MOD='ashen-gate-skill-trees';
const n=(id,perkId,o={})=>({id,perkId,x:100,y:100,requiresAll:[],requiresAny:[],excludes:[],status:'test',visibility:'player',display:'shown',...o});
const tree={id:'IC-TREE',name:'[TEST] Tree',description:'',status:'test',visibility:'player',sourceRef:null,provider:{kind:'generic_points',maxPoints:10},nodes:[
  n('NODE-A','PERK-IC-A'),n('NODE-B','PERK-IC-B',{x:400,requiresAll:['NODE-A']}),n('NODE-C','PERK-IC-C',{x:700,excludes:['NODE-D']}),n('NODE-D','PERK-IC-D',{x:1000,excludes:['NODE-C']}),
  {id:'NODE-T',name:'Hidden',description:'',cost:1,x:1300,y:100,requiresAll:[],requiresAny:[],excludes:[],status:'test',visibility:'player',display:'teaser'}]};
const journal={flags:{[MOD]:{privateStore:true,payload:{schema:'ag-skill-trees/0.3',trees:[tree]}}},async setFlag(m,k,v){this.flags[m][k]=v;}};
const sheets=[];
const perk=(id,sourceId,name)=>({id,uuid:`Item.${id}`,documentName:'Item',type:'feat',name,img:'icons/test.webp',sheet:{render:force=>sheets.push([id,force])},
  system:{description:{value:'<table><tr><td>Use</td></tr></table><p>Rules text</p>'}},testUserPermission:()=>true,
  flags:{'ashen-gate-manager':{source:{sourceId,entityType:'ProfessionPerk',status:'approved',visibility:'player',definition:{id:sourceId,point_cost:1}}}},
  toObject(){return structuredClone({name:this.name,type:this.type,img:this.img,system:this.system,flags:this.flags});}});
const gm={id:'gm',isGM:true},player={id:'player1',isGM:false};
const actor={id:'A1',name:'[TEST] Hero',type:'character',isOwner:true,flags:{},items:[],testUserPermission:()=>true,
  async setFlag(m,k,v){this.flags[m]??={};this.flags[m][k]=structuredClone(v);},
  async createEmbeddedDocuments(_t,data){const docs=data.map(d=>{const doc={...structuredClone(d),id:`EMB${Math.random()}`,sheet:{render:force=>sheets.push([doc.id,force])},async delete(){actor.items=actor.items.filter(x=>x!==doc);}};return doc;});actor.items.push(...docs);return docs;}};
globalThis.game={modules:new Map([[MOD,{id:MOD,active:true}]]),
  settings:{register:()=>{},registerMenu:()=>{},get:(_m,k)=>saved.get(k)??(k==='playerAccessEnabled'?true:undefined),set:async(_m,k,v)=>{saved.set(k,v);return v;}},
  journal:{contents:[journal]},items:{contents:['A','B','C','D'].map(x=>perk(`W${x}`,`PERK-IC-${x}`,`[TEST] Perk ${x}`))},
  actors:{contents:[actor],get:id=>id==='A1'?actor:null},user:gm,users:{contents:[gm,player],get:id=>[gm,player].find(u=>u.id===id),activeGM:gm},socket:{on:()=>{},emit:()=>{}}};
globalThis.ui={actors:null,notifications:{info:m=>notes.push(m),error:m=>notes.push(m)}};
await import('../scripts/main.js');
oneTime.get('init')();oneTime.get('ready')();
const api=game.modules.get(MOD).api;
const app=api.open();app.treeId='IC-TREE';app.actorId='A1';
const click=(act,id,extra={})=>app._clicked({target:{closest:sel=>sel==='[data-act]'?{dataset:{act,id},closest:()=>null}:null}, ...extra});
async function prepare(){return app.constructor.prototype._prepareContext.call(app,{});}
const D=foundry.applications.api.DialogV2,realConfirm=D.confirm;
let asked=0;D.confirm=async()=>{asked++;return true;};

test('window: a player pressing Unlock with no GM online is told first, the confirm never opens, and nothing is sent or spent',async()=>{
  game.user=gm;await api.grantPoints(actor,'IC-TREE',5,'Start');await click('publish');
  game.user=player;app.playerPreview=false;app.nodeId='NODE-A';await prepare();
  const emitted=[],emit=game.socket.emit;game.socket.emit=(...a)=>emitted.push(a);
  game.users.activeGM=null;notes.length=0;asked=0;
  try{
    await click('request','NODE-A');
    assert.ok(notes.some(m=>/A GM must be logged in/.test(m)),JSON.stringify(notes));
    assert.equal(asked,0,'the "Unlock this perk?" dialog never opened');
    assert.equal(emitted.length,0,'no request went out');
    assert.equal(actor.items.length,0);
  }finally{game.socket.emit=emit;game.users.activeGM=gm;game.user=gm;}
});

test('window: the GM pressing Unlock confirms, unlocks and adds the perk to the sheet',async()=>{
  game.user=gm;app.nodeId='NODE-A';app.playerPreview=false;await prepare();notes.length=0;asked=0;
  await click('purchase','NODE-A');
  assert.equal(asked,1,'one confirmation');
  assert.ok(notes.some(m=>/unlocked and added to \[TEST\] Hero/.test(m)),JSON.stringify(notes));
  assert.equal(actor.items.length,1);
  D.confirm=realConfirm;
});
