// 0.35.2 An Individual quest reaches its owner while they are offline; an update import that drops an objective with progress is
// shown as blocked in the preview. Mocked Foundry: proves logic, not the live UI.
import test from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MOD,initialState,projectionOwnership,planQuestImport,orphanedObjectiveKeys} from '../scripts/core.mjs';
import {saveRecord,getPrivate,previewQuestImport,importQuests} from '../scripts/store.mjs';

const example=JSON.parse(fs.readFileSync(new URL('../docs/fixtures/item-rewards/quest-item-rewards.json',import.meta.url),'utf8'));
const ID='QUEST-TEST-BEAST-OF-THE-FEN';
const quest=(objectives)=>{const r=structuredClone(example.records[0]);delete r.outcomes.item_rewards;if(objectives)r.objectives=objectives;return r;};
const pkg=records=>({schema_version:'ag-quest-source/0.1',records});

test('projectionOwnership grants an Actor owner who is offline (ownership does not depend on being connected)',()=>{
 const s=initialState(quest(),{scope:'individual',actorId:'act01'});
 const actor={testUserPermission:u=>u.id!=='denied'};
 assert.deepEqual(projectionOwnership(s,actor,[{id:'online',active:true},{id:'offline',active:false},{id:'denied',active:true}]),{default:0,online:2,offline:2});
});

function setup(){
 const docs=[];let id=0;
 const gm={id:'gm',isGM:true,active:true},player={id:'p1',isGM:false,active:false};
 function pathSet(obj,path,value){const x=path.split('.');for(let i=0;i<x.length-1;i++)obj=obj[x[i]]??={};obj[x.at(-1)]=value;}
 class Doc{constructor(data){this._id=String(++id);this.name=data.name;this.flags=data.flags??{};this.ownership=data.ownership??{default:0};this.pages=(data.pages||[]).map(p=>{const page={text:p.text,update:async f=>{for(const [k,v] of Object.entries(f))pathSet(page,k,v);}};return page;});}
  getFlag(mod,key){return this.flags?.[mod]?.[key];}
  async update(fields){for(const [k,v] of Object.entries(fields))pathSet(this,k,v);return this;}
  async delete(){docs.splice(docs.indexOf(this),1);}
  testUserPermission(user){return user.isGM||(this.ownership?.[user.id]??this.ownership?.default)>=2;}}
 globalThis.JournalEntry={create:async data=>{const j=new Doc(data);docs.push(j);return j;}};
 const hero={id:'act01',name:'[TEST] Hero',flags:{},testUserPermission:u=>u.isGM||u.id==='p1'};
 const actors=[hero];actors.get=i=>actors.find(a=>a.id===i)??null;
 globalThis.game={user:gm,users:[gm,player],journal:docs,actors,items:{contents:[]},folders:[],packs:{get:()=>null}};
 globalThis.foundry={utils:{randomID:n=>'R'.repeat(n)}};
 globalThis.fromUuid=async()=>null;
 return {docs,player};
}

test('an Individual quest published while its player is offline is readable by that player, with Character Notes',async()=>{
 const {docs,player}=setup();
 const src=quest();
 await saveRecord(src,{state:{...initialState(src,{scope:'individual',actorId:'act01'}),status:'Active'}});
 const view=docs.find(d=>d.getFlag(MOD,'public')&&d.getFlag(MOD,'view')?.id===ID);
 assert.ok(view,'the player view exists');
 assert.equal(view.ownership.p1,2,'the offline owner gets Observer');
 assert.ok(view.testUserPermission(player));
 const notes=docs.find(d=>d.getFlag(MOD,'notesFor')===ID);
 assert.equal(notes?.ownership.p1,3,'the offline owner gets their Character Notes journal');
});

test('orphanedObjectiveKeys lists progress and reveal keys the source no longer defines',()=>{
 const src=quest([{key:'slay',goal:'g'}]);
 assert.deepEqual(orphanedObjectiveKeys(src,{progress:{slay:'complete',track:'pending'},objectiveReveal:['hunt','track']}),['track','hunt']);
 assert.deepEqual(orphanedObjectiveKeys(src,{progress:{slay:'complete'},objectiveReveal:['slay']}),[]);
});

test('update preview marks a quest blocked when the new file drops an objective with progress; the import keeps the quest as is',async()=>{
 setup();
 const old=quest([{key:'slay',goal:'[TEST] Deal with the beast.'},{key:'track',goal:'[TEST] Track it to its lair.'}]);
 await saveRecord(old,{state:{...initialState(old),status:'Active',progress:{track:'complete'}}});
 const renamed=quest([{key:'slay',goal:'[TEST] Deal with the beast.'},{key:'follow',goal:'[TEST] Follow the tracks.'}]);
 const prev=previewQuestImport(pkg([renamed]),{mode:'update'});
 assert.equal(prev.rows[0].action,'update');
 assert.equal(prev.rows[0].blocked,true);
 assert.match(prev.rows[0].reason,/^Blocked, will not update: .*“\[TEST\] Track it to its lair\.”.*kept as is\.$/);
 assert.ok(!prev.rows[0].reason.includes('track'),'no raw objective key in the reason');
 assert.equal(prev.warnings.length,1);assert.match(prev.warnings[0],/Blocked, will not update/);
 const report=await importQuests(pkg([renamed]),{mode:'update'});
 assert.deepEqual(report.updated,[]);
 assert.deepEqual(report.failed,[{id:ID,reason:prev.rows[0].reason}]);
 assert.deepEqual(getPrivate(ID).getFlag(MOD,'source').objectives.map(o=>o.key),['slay','track'],'definition unchanged');
 assert.deepEqual(getPrivate(ID).getFlag(MOD,'state').progress,{track:'complete'},'campaign state unchanged');
 // Skip mode and a compatible update are not blocked.
 assert.equal(previewQuestImport(pkg([renamed])).rows[0].blocked,undefined);
 const kept=quest([{key:'slay',goal:'[TEST] Deal with the beast, again.'},{key:'track',goal:'[TEST] Track it.'}]);
 const ok=previewQuestImport(pkg([kept]),{mode:'update'});
 assert.equal(ok.rows[0].blocked,undefined);assert.match(ok.rows[0].reason,/keeps its status/);
 assert.deepEqual((await importQuests(pkg([kept]),{mode:'update'})).updated,[ID]);
});

test('planQuestImport without existing states plans as before',()=>{
 const rows=planQuestImport(pkg([quest()]),new Set([ID]),{mode:'update'}).rows;
 assert.equal(rows[0].action,'update');assert.equal(rows[0].blocked,undefined);
});

test('republishAll re-shares a quest that was published without its offline owner, and leaves an up-to-date one alone',async()=>{
 const {docs}=setup();
 const {republishAll}=await import('../scripts/store.mjs');
 const src=quest();
 await saveRecord(src,{state:{...initialState(src,{scope:'individual',actorId:'act01'}),status:'Active'}});
 // Simulate a projection made by 0.35.1 while the player was offline: no grant for p1.
 const stale=docs.find(d=>d.getFlag(MOD,'public'));stale.ownership={default:0,gm:2};stale.flags[MOD].accessSignature='old';
 assert.deepEqual(await republishAll(),[]);
 const view=docs.find(d=>d.getFlag(MOD,'public'));
 assert.notEqual(view,stale);assert.equal(view.ownership.p1,2);
 const before=docs.length;let writes=0;for(const d of docs){const u=d.update.bind(d);d.update=async f=>{writes++;return u(f);};}
 assert.deepEqual(await republishAll(),[]);
 assert.equal(docs.length,before);assert.equal(writes,0,'nothing is rewritten when the views are current');
});
