/** Performance pass (0.112.1): the import preview reads the world once per pass. Mocked Foundry: proves the logic, not the live Forge UI. */
import test from 'node:test';
import assert from 'node:assert/strict';

const managerId='ashen-gate-manager';
function collection(){
  const contents=[];
  return {contents,get(id){return contents.find(x=>x.id===id);},values(){return contents.values();},filter(fn){return contents.filter(fn);},find(fn){return contents.find(fn);},some(fn){return contents.some(fn);}};
}
function setPath(object,dottedPath,value){
  const parts=dottedPath.split('.');let current=object;
  for(const part of parts.slice(0,-1))current=current[part]??={};
  current[parts.at(-1)]=structuredClone(value);
}
function makeDocument(documentName,data,index){
  const doc={...structuredClone(data),id:`agmock${index}`,documentName,uuid:`${documentName}.agmock${index}`};
  doc.getFlag=(namespace,key)=>doc.flags?.[namespace]?.[key]??null;
  doc.setFlag=async(namespace,key,value)=>{doc.flags??={};doc.flags[namespace]??={};doc.flags[namespace][key]=structuredClone(value);};
  doc.unsetFlag=async(namespace,key)=>{if(doc.flags?.[namespace])delete doc.flags[namespace][key];};
  doc.get=dottedPath=>dottedPath.split('.').reduce((value,key)=>value?.[key],doc);
  doc.update=async changes=>{for(const [key,value] of Object.entries(changes))setPath(doc,key,value);return doc;};
  doc.toObject=()=>structuredClone(Object.fromEntries(Object.entries(doc).filter(([,value])=>typeof value!=='function')));
  doc.testUserPermission=()=>true;
  return doc;
}
function installMockFoundry(){
  const instances=[];let nextId=0;
  const collections={items:collection(),journal:collection(),actors:collection(),tables:collection(),macros:collection(),folders:collection()};
  const callbacks={once:new Map(),on:new Map()};
  const actionElements=['preview','select','apply'].map(agAction=>({dataset:{agAction},listeners:{},addEventListener(type,listener){this.listeners[type]=listener;}}));
  // 0.46.0: the Import picker is the kit fileButton (.ag-file); the Development profile is the one drafts control.
  const fileInput={files:[],value:'',listeners:{},addEventListener(type,listener){this.listeners[type]=listener;}};
  const fileButton={disabled:false,listeners:{},addEventListener(type,listener){this.listeners[type]=listener;}};
  const fileWrap={dataset:{agFileKind:'import'},querySelector(selector){return selector==='[data-ag-file-button]'?fileButton:selector==='input[type="file"]'?fileInput:null;}};
  const draftToggle={value:'session-safe',listeners:{},addEventListener(type,listener){this.listeners[type]=listener;}};
  const root={style:{setProperty(){}},dataset:{},classList:{add(){},remove(){},contains(){return false;}},
    querySelector(selector){if(selector==='[data-ag-profile]')return draftToggle;return null;},
    querySelectorAll(selector){return selector==='[data-ag-action]'?actionElements:selector==='.ag-file'?[fileWrap]:[];}};
  class ApplicationV2{constructor(){instances.push(this);this.element=root;}async render(){return this;}async _onRender(){}}
  const byType={Item:collections.items,JournalEntry:collections.journal,Actor:collections.actors,RollTable:collections.tables,Macro:collections.macros};
  for(const [type,target] of Object.entries(byType))globalThis[type]={create:async data=>{const doc=makeDocument(type,data,++nextId);target.contents.push(doc);return doc;}};
  globalThis.Folder={create:async data=>{const doc={...structuredClone(data),id:`agfolder${collections.folders.contents.length+1}`};collections.folders.contents.push(doc);return doc;}};
  const settings=new Map();
  const managerModule={id:managerId,api:null};
  globalThis.game={user:{isGM:true,id:'v441-gm'},world:{id:'v441-mock'},modules:new Map([[managerId,managerModule]]),...collections,
    settings:{menus:new Map(),register(){},registerMenu(_namespace,key,value){this.menus.set(key,value);},get(_namespace,key){return settings.get(key);},async set(_namespace,key,value){settings.set(key,structuredClone(value));}},packs:new Map()};
  globalThis.Hooks={on:(name,fn)=>callbacks.on.set(name,fn),off(){},once:(name,fn)=>callbacks.once.set(name,fn)};
  globalThis.foundry={applications:{api:{ApplicationV2,HandlebarsApplicationMixin:Base=>class extends Base{},DialogV2:{confirm:async()=>true}}},
    utils:{deepClone:structuredClone,randomID:()=>`ag-r${++nextId}`}};
  globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{NONE:0}};
  globalThis.ui={notifications:{info(){},error(message){throw new Error(message);}}};
  globalThis.fetch=async()=>({ok:true,status:200});
  return {callbacks,collections,instances,managerModule,actionElements,fileInput,draftToggle,settings};
}

async function pick(runtime,file){runtime.fileInput.files=[file];runtime.fileInput.value=file.name;await runtime.fileInput.listeners.change();}
async function waitFor(predicate,message){
  for(let attempt=0;attempt<2000;attempt++){
    if(predicate())return;
    await new Promise(resolve=>setTimeout(resolve,5));
  }
  assert.fail(message);
}
const rec=(id,name,over={})=>({id,entity_type:'Material',status:'approved',version:'1.0.0',visibility:'player',refs:[],provenance:{source:'t'},
  foundry:{document_type:'Item',data:{name,type:'loot',system:{description:{value:`<p>${name}</p>`},quantity:1,price:{value:5}}}},...over});
const npc=(id,name)=>({id,entity_type:'NPC',status:'approved',version:'1.0.0',visibility:'player',refs:[],provenance:{source:'t'},
  foundry:{document_type:'Actor',data:{name,type:'npc',system:{abilities:{str:{value:10}}}}}});
const pkg=records=>({manifest:{schema_version:'ag-foundry-import/0.1',package_id:'PKG-PERF',version:'1.0.0'},records});
const fileOf=(name,payload)=>{const text=JSON.stringify(payload);return {name,size:text.length,text:async()=>text};};

/**
 * Performance pass: the import preview reads the world once for the whole pass instead of once per record. Every record must
 * still get the action it got before. (Mocked Foundry: proves the planner and the preview loop, not the live Forge UI.)
 */
test('import preview: every record gets the same action when the world is read once for the pass',async()=>{
  const runtime=installMockFoundry();
  await import(`../scripts/main.js?perf=${Date.now()}${Math.random()}`);
  runtime.callbacks.once.get('init')?.();
  runtime.callbacks.once.get('ready')?.();
  await runtime.managerModule.api.open();
  const app=runtime.instances.at(-1);
  await app._onRender({},{});
  runtime.draftToggle.value='development';
  await runtime.draftToggle.listeners.change({target:runtime.draftToggle});
  const click=name=>runtime.actionElements.find(el=>el.dataset.agAction===name).listeners.click({preventDefault(){}});
  // Round 1: import five records so the world holds documents Manager made.
  await pick(runtime,fileOf('first.json',pkg([rec('MAT-SAME','Same Rope'),rec('MAT-EDIT','Edit Rope'),rec('MAT-TWICE','Twice Rope'),npc('NPC-HOME','Home Orin')])));
  assert.deepEqual(app.errors,[]);
  await click('select');
  void click('apply');
  await waitFor(()=>runtime.settings.has('importHistory')&&!app.busy,'first import did not finish');
  assert.equal(runtime.collections.items.contents.length,3);
  // The world now also holds a copy of MAT-TWICE (two documents share the id) and a hand-made Item named like a new record.
  const twice=runtime.collections.items.contents.find(d=>d.flags['ashen-gate-manager'].source.sourceId==='MAT-TWICE');
  await globalThis.Item.create(structuredClone({name:'Twice Rope',type:'loot',flags:twice.flags,system:{}}));
  await globalThis.Item.create({name:'Taken Name',type:'loot',system:{}});
  // Round 2: the same records (one edited), a new one, a new one whose name a hand-made Item already has, and two Actors.
  const second=pkg([rec('MAT-SAME','Same Rope'),rec('MAT-EDIT','Edit Rope',{foundry:{document_type:'Item',data:{name:'Edit Rope',type:'loot',system:{description:{value:'<p>Edited in the package</p>'},quantity:1,price:{value:5}}}}}),
    rec('MAT-TWICE','Twice Rope'),rec('MAT-FRESH','Fresh Rope'),rec('MAT-CLASH','Taken Name'),npc('NPC-HOME','Home Orin'),npc('NPC-NEW','New Orin')]);
  await pick(runtime,fileOf('second.json',second));
  assert.deepEqual(app.errors,[]);
  const actions=Object.fromEntries(app.preview.map(r=>[r.id,r.action]));
  assert.deepEqual(actions,{'MAT-SAME':'unchanged','MAT-EDIT':'update','MAT-TWICE':'blocked','MAT-FRESH':'create','MAT-CLASH':'blocked','NPC-HOME':'skipped','NPC-NEW':'create'});
  assert.match(app.preview.find(r=>r.id==='MAT-TWICE').reason,/share this permanent ID/);
  assert.match(app.preview.find(r=>r.id==='MAT-CLASH').reason,/same name/);
  assert.deepEqual(app.preview.map(r=>r.id),['MAT-SAME','MAT-EDIT','MAT-TWICE','MAT-FRESH','MAT-CLASH','NPC-HOME','NPC-NEW'],'rows stay in dependency order');
});
