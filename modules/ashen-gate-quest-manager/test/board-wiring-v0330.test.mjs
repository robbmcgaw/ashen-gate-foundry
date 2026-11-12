// 0.33.0 Bounty Board wired through main.mjs, store.mjs and board-store.mjs with an in-memory Journal collection and mocked users.
// Mocked Foundry only: it proves what is stored, who can read it and what the actions do; it does not prove the live Forge windows.
import test from 'node:test';import assert from 'node:assert/strict';
import {MOD} from '../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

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
const html=async tab=>{const app=await api.open();app.tab=tab;return app.render();};
const click=async(action,id,extra={})=>{const app=await api.open();const btn={dataset:{action,id},...extra};await app.action(btn,{querySelector:()=>null,querySelectorAll:()=>[]});return app;};

test('the API is there, frozen, and says its contract',()=>{
 assert.equal(api.board.contract,'ag-bounty-board/1');assert.ok(Object.isFrozen(api.board));
 assert.deepEqual(Object.keys(api.board).sort(),['accept','contract','list','mine','pin','reorder','tags','unpin','update']);
 assert.equal(api.version,MODULE_VERSION);
});
test('tabs: players get four, the GM six with Bounty Board before the GM-only tabs; same tabs every time',async()=>{
 const tabsOf=h=>[...h.matchAll(/data-tab="(\w+)"/g)].map(m=>m[1]);
 as(alice);assert.deepEqual(tabsOf(await html('party')),['party','individual','journal','board']);
 as(gm);const t=tabsOf(await html('party'));assert.deepEqual(t,['party','individual','journal','board','quests','setup']);assert.ok(t.length<=6);
 assert.match(await html('board'),/>\s*<i class="fa-solid fa-thumbtack" aria-hidden="true"><\/i> Bounty Board<\/button>/);
});
test('nothing posted: players and the GM see the empty state',async()=>{
 as(alice);assert.match(await html('board'),/No postings right now\./);
 as(gm);assert.match(await html('board'),/No postings right now\./);assert.deepEqual(api.board.list(),[]);
 assert.equal(cardDocs().length,0);
});
test('posting a hidden quest stores a card Journal that holds the card and nothing else',async()=>{
 as(gm);
 await api.board.pin('QUEST-TEST-CINDER',{title:'Slay the Cinder King',poster:'Warden Vale',tags:['Hunt'],reward:'A seat at the Warden\'s table'});
 await api.board.pin('ORDER-TEST-LANTERNS',{tags:['Crafting']});
 assert.equal(cardDocs().length,2);
 const all=JSON.stringify(cardDocs().map(d=>({name:d.name,flags:d.flags,pages:d.pages.map(p=>p.text.content),own:d.ownership})));
 for(const leak of [SECRET,'GM NOTE','GM issuer note','secret purse','public text of [TEST] Cinder','Quiet job','Draft'])assert.ok(!all.includes(leak),`leaked ${leak}`);
 const cinder=cardDocs().find(d=>d.getFlag(MOD,'card').questId==='QUEST-TEST-CINDER');
 assert.equal(cinder.name,'Quest Board — Slay the Cinder King');assert.deepEqual(cinder.ownership,{default:2});
 assert.equal(journal.filter(j=>j.getFlag(MOD,'public')===true&&j.getFlag(MOD,'view').id==='QUEST-TEST-CINDER').length,0,'the hidden quest still has no player view');
 await assert.rejects(()=>api.board.pin('QUEST-TEST-DRAFT'),/drafts stay GM only/);
 assert.equal(settings.boardTags.join(),'Hunt,Crafting');
});
test('a player sees the two cards, in board order, with state words, and no unposted or hidden text',async()=>{
 as(alice);
 const cards=api.board.mine();assert.deepEqual(cards.map(c=>c.title),['Slay the Cinder King','[TEST] Lantern Order']);
 assert.deepEqual(cards.map(c=>[c.status,c.canOpen]),[['Open',false],['Open',true]]);
 const page=await html('board');
 assert.match(page,/Slay the Cinder King/);assert.match(page,/id="agb-accept-QUEST-TEST-CINDER"/);assert.match(page,/id="agb-open-ORDER-TEST-LANTERNS"/);assert.doesNotMatch(page,/agb-open-QUEST-TEST-CINDER/);
 for(const leak of [SECRET,'GM NOTE','issuer','secret purse','Quiet job','Draft','Visible step'])assert.ok(!page.includes(leak),`leaked ${leak}`);
 assert.match(page,/data-ag-fold-key="board-tag:Hunt"/);assert.match(page,/data-ag-fold-key="board-tag:Crafting"/);
});
test('GM-only calls are refused for a player in the API; nothing changes',async()=>{
 as(alice);const before=JSON.stringify(cardDocs().map(d=>d.flags));
 assert.throws(()=>api.board.list(),/GM permission/);assert.throws(()=>api.board.tags(),/GM permission/);
 for(const call of [()=>api.board.pin('QUEST-TEST-QUIET'),()=>api.board.unpin('QUEST-TEST-CINDER'),()=>api.board.update('QUEST-TEST-CINDER',{title:'x'}),()=>api.board.reorder(['ORDER-TEST-LANTERNS'])])await assert.rejects(call,/GM permission/);
 assert.equal(JSON.stringify(cardDocs().map(d=>d.flags)),before);
 // and not through the window either: the action stops at the GM check
 notes.length=0;const app=await api.open();game.user=alice;await app.action({dataset:{action:'board-unpin',id:'QUEST-TEST-CINDER'}},{});
 assert.ok(notes.some(n=>n[0]==='error'&&/GM permission/.test(n[1])));
 assert.equal(cardDocs().length,2);
});
test('Player Access off: a player cannot read the board or accept; a Test player can',async()=>{
 settings.playerAccessEnabled=false;
 as(bob);assert.throws(()=>api.board.mine(),/hidden by the GM/);await assert.rejects(()=>api.board.accept('ORDER-TEST-LANTERNS'),/hidden by the GM/);
 testPlayers=['tess'];as(tess);
 assert.equal(api.board.mine().length,2);
 assert.equal((await api.board.accept('ORDER-TEST-LANTERNS')).status,'accepted');
 testPlayers=[];settings.playerAccessEnabled=true;
 assert.deepEqual(flagStore.bob.board,undefined);
});
test('accept on a hidden quest: tracked list gets it, nothing is revealed, the player still cannot read the quest',async()=>{
 as(alice);
 const res=await api.board.accept('QUEST-TEST-CINDER');assert.equal(res.status,'accepted');assert.equal(res.canOpen,false);
 assert.deepEqual(flagStore.alice.board,{accepted:['QUEST-TEST-CINDER']});
 assert.ok(api.tracking.getState().ids.includes('QUEST-TEST-CINDER'));
 assert.deepEqual(api.tracking.get(),[],'tracked, but not visible: the tracker shows nothing about it');
 assert.equal(api.getVisibleObjective('QUEST-TEST-CINDER'),null);
 assert.equal(api.board.mine().find(c=>c.questId==='QUEST-TEST-CINDER').status,'Accepted');
 as(gm);const st=api.getGMState('QUEST-TEST-CINDER');assert.equal(st.revealed,false);assert.equal(st.status,'Available');
 assert.deepEqual(api.board.list().find(p=>p.questId==='QUEST-TEST-CINDER').acceptedBy,[{userId:'alice',name:'Alice'}]);
 as(bob);assert.equal(api.board.mine().find(c=>c.questId==='QUEST-TEST-CINDER').status,'Open','another player is unaffected');
});
test('accept through the window button: notice, focus target, error on a closed posting',async()=>{
 as(alice);notes.length=0;
 const app=await click('board-accept','ORDER-TEST-LANTERNS');
 assert.ok(notes.some(n=>n[0]==='info'&&/Accepted\. It is in your tracked quests/.test(n[1])));
 assert.match(await html('board'),/Accepted<\/span>/);
 assert.doesNotMatch(app.lastHTML,/agb-accept-ORDER-TEST-LANTERNS/);
 as(gm);await api.setGMState('ORDER-TEST-LANTERNS',{status:'Completed'});as(alice);
 assert.equal(api.board.mine().find(c=>c.questId==='ORDER-TEST-LANTERNS').status,'Completed');
 notes.length=0;await click('board-accept','QUEST-TEST-QUIET');assert.ok(notes.some(n=>n[0]==='error'&&/not on the board/.test(n[1])));
 as(gm);await api.setGMState('ORDER-TEST-LANTERNS',{status:'Active'});
});
test('after the GM reveals the quest, existing rules apply: Open quest is offered and the tracker can show it',async()=>{
 as(gm);await api.setGMState('QUEST-TEST-CINDER',{revealed:true,status:'Active'});
 as(alice);
 assert.equal(api.board.mine().find(c=>c.questId==='QUEST-TEST-CINDER').canOpen,true);
 const tracked=api.tracking.get().filter(v=>v.id==='QUEST-TEST-CINDER');assert.equal(tracked.length,1);
 assert.deepEqual(tracked[0].objectives.map(o=>o.goal),['[TEST] Visible step'],'revealed objectives only; the secret one stays secret');
 assert.ok(!JSON.stringify(tracked).includes(SECRET));
 as(gm);await api.setGMState('QUEST-TEST-CINDER',{revealed:false,status:'Available'});
});
test('keyboard ordering: Move down / Move up buttons reorder, announce, and refuse at the ends and with unsaved edits',async()=>{
 as(gm);
 assert.deepEqual(api.board.list().map(p=>p.questId),['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 const app=await click('board-move-down','QUEST-TEST-CINDER');
 assert.deepEqual(api.board.list().map(p=>p.questId),['ORDER-TEST-LANTERNS','QUEST-TEST-CINDER']);
 assert.deepEqual(api.board.mine().map(c=>c.questId),['ORDER-TEST-LANTERNS','QUEST-TEST-CINDER'],'players see the new order');
 await click('board-move-down','QUEST-TEST-CINDER');assert.deepEqual(api.board.list().map(p=>p.questId),['ORDER-TEST-LANTERNS','QUEST-TEST-CINDER'],'last stays last');
 await click('board-move-up','QUEST-TEST-CINDER');assert.deepEqual(api.board.list().map(p=>p.questId),['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 app.boardGuard.markDirty();notes.length=0;
 await click('board-move-down','QUEST-TEST-CINDER');assert.ok(notes.some(n=>n[0]==='error'&&/Save or cancel your posting changes/.test(n[1])));
 assert.deepEqual(api.board.list().map(p=>p.questId),['QUEST-TEST-CINDER','ORDER-TEST-LANTERNS']);
 app.boardGuard.markClean();
});
test('Unsaved changes guard: picking another posting, a tab switch and closing ask first; Keep editing leaves everything',async()=>{
 as(gm);const app=await api.open();app.tab='board';app.boardId='QUEST-TEST-CINDER';await app.render();app.boardGuard.markDirty();
 answer='cancel';
 await app.action({dataset:{action:'board-select',id:'ORDER-TEST-LANTERNS'}},{});assert.equal(app.boardId,'QUEST-TEST-CINDER','Keep editing is the default');assert.equal(app.boardGuard.dirty,true);
 assert.equal(await app.close()===app,true);assert.equal(app.rendered,true,'the window stays open');
 assert.ok(dialogs.some(d=>/Discard unsaved changes\?/.test(d.window?.title)),'the shared discard dialog');
 answer='confirm';
 await app.action({dataset:{action:'board-select',id:'ORDER-TEST-LANTERNS'}},{});assert.equal(app.boardId,'ORDER-TEST-LANTERNS');assert.equal(app.boardGuard.dirty,false);
});
test('Save posting updates the card; Unpin keeps the text; unposting removes the card Journal',async()=>{
 as(gm);const app=await api.open();app.tab='board';app.boardId='QUEST-TEST-CINDER';
 const root={querySelector:sel=>({'#agb-title':{value:'Hunt the Cinder King'},'#agb-pitch':{value:'Bring **proof**.'},'#agb-poster':{value:'Warden Vale'},'#agb-difficulty':{value:'Levels 3-4'},'#agb-reward':{value:'200 gp'},'#agb-tags':{value:'Hunt, Boss'},'#agb-expiry':{value:'Until the festival'}}[sel]??null)};
 await app.action({dataset:{action:'board-save'}},root);
 const card=cardDocs().find(d=>d.getFlag(MOD,'card').questId==='QUEST-TEST-CINDER').getFlag(MOD,'card');
 assert.equal(card.title,'Hunt the Cinder King');assert.equal(card.pitch,'<p>Bring <strong>proof</strong>.</p>');assert.deepEqual(card.tags,['Hunt','Boss']);assert.equal(card.expiry,'Until the festival');
 assert.deepEqual(settings.boardTags,['Hunt','Crafting','Boss']);
 await click('board-unpin','QUEST-TEST-CINDER');
 assert.equal(cardDocs().length,1);as(alice);assert.deepEqual(api.board.mine().map(c=>c.questId),['ORDER-TEST-LANTERNS']);
 as(gm);assert.equal(api.board.list({includeUnposted:true}).find(p=>p.questId==='QUEST-TEST-CINDER').posting.title,'Hunt the Cinder King');
 await api.board.pin('QUEST-TEST-CINDER');assert.equal(cardDocs().length,2);
});
test('archiving or deleting a posted quest takes its card away at once',async()=>{
 as(gm);
 await api.archiveQuests(['ORDER-TEST-LANTERNS']);assert.equal(cardDocs().length,1);
 assert.equal(api.board.list().find(p=>p.questId==='ORDER-TEST-LANTERNS').refusal.includes('Archived'),true,'the GM still sees it, marked');
 await api.restoreQuests(['ORDER-TEST-LANTERNS']);assert.equal(cardDocs().length,2);
 await api.deleteQuests(['QUEST-TEST-CINDER']);assert.equal(cardDocs().length,1);
 assert.equal(api.board.list().some(p=>p.questId==='QUEST-TEST-CINDER'),false);
});
test('Post to board from a quest editor and in bulk: drafts are skipped, hidden quests ask first, nothing is revealed',async()=>{
 as(gm);const app=await api.open();app.tab='quests';
 await app.action({dataset:{action:'board-pin-quest',id:'QUEST-TEST-QUIET'}},{});
 assert.ok(api.board.list().some(p=>p.questId==='QUEST-TEST-QUIET'));
 app.picked=new Set(['QUEST-TEST-DRAFT','QUEST-TEST-QUIET']);dialogs.length=0;
 await app.action({dataset:{action:'bulk-board'}},{});
 assert.ok(dialogs.some(d=>/Nothing to post/.test(d.window?.title??'')||/Already on the board|drafts stay GM only/.test(d.content??'')),'nothing postable: it says why');
 await api.board.unpin('QUEST-TEST-QUIET');
 await api.importQuests({records:[rec('QUEST-TEST-BULK','[TEST] Bulk job')]});
 app.picked=new Set(['QUEST-TEST-DRAFT','QUEST-TEST-QUIET','QUEST-TEST-BULK']);dialogs.length=0;
 await app.action({dataset:{action:'bulk-board'}},{});
 const ids=api.board.list().map(p=>p.questId);assert.ok(ids.includes('QUEST-TEST-QUIET')&&ids.includes('QUEST-TEST-BULK')&&!ids.includes('QUEST-TEST-DRAFT'));
 assert.equal(api.getGMState('QUEST-TEST-BULK').revealed,false,'posting a hidden quest did not reveal it');
 assert.ok(dialogs.some(d=>/Players will see only the board card/.test(d.content??'')||/Players will see only the board card/.test(JSON.stringify(d))),'the confirmation said the quest stays hidden');
});
test('Export JSON has no postings; a re-import in update mode keeps them; the editor shows Post to board / Unpin from board',async()=>{
 as(gm);
 assert.ok(!JSON.stringify(api.exportSource()).includes('"board"'));
 const rep=await api.importQuests({records:[rec('QUEST-TEST-QUIET','[TEST] Quiet job (renamed)')]},{mode:'update'});assert.deepEqual(rep.updated,['QUEST-TEST-QUIET']);
 assert.equal(api.getGMState('QUEST-TEST-QUIET').board.pinned,true,'play state, including the posting, is never overwritten by an import');
 const app=await api.open();app.tab='quests';app.gmId='QUEST-TEST-QUIET';assert.match(await app.render(),/data-action="board-unpin-quest"/);
 app.gmId='QUEST-TEST-DRAFT';assert.match(await app.render(),/data-action="board-pin-quest"/);
 app.picked=new Set(['QUEST-TEST-QUIET']);assert.match(await app.render(),/Post to board…/);
});
test('GM editor markup after a render: scroll containers, ids for focus, the hidden-quest notice',async()=>{
 as(gm);const app=await api.open();app.tab='board';app.boardId=api.board.list()[0].questId;
 const page=await app.render();
 for(const key of ['split:board','board-list'])assert.match(page,new RegExp(`data-ag-scroll="${key}"`));
 assert.match(page,/data-ag-scroll="board-edit:/);assert.match(page,/id="agb-sel-/);assert.match(page,/class="ag-split agq-split"/);
 assert.match(page,/<datalist id="agb-taglist"><option value="Hunt">/);
});
test('a redraw keeps the same scroll containers (keys) so scroll and focus are restored by the window',async()=>{
 const keys=h=>[...h.matchAll(/data-ag-scroll="([^"]+)"/g)].map(m=>m[1]);
 as(alice);const a=keys(await html('board')),b=keys(await html('board'));assert.deepEqual(a,b);assert.ok(a.includes('board:player'));
 as(gm);const app=await api.open();app.tab='board';app.boardId=api.board.list()[0].questId;const c=keys(await app.render()),d=keys(await app.render());assert.deepEqual(c,d);
 assert.ok(new Set(c).size===c.length,'each container has its own key');
});
