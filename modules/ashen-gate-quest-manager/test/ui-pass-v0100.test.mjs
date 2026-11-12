// 0.10.0 UI pass. Mocked Foundry: proves the markup contract, D4 saving and confirm wiring, not the live look.
import test from 'node:test';import assert from 'node:assert/strict';
import {MOD} from '../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');
const callbacks=new Map(),dialogs=[],sets=[],notes=[];let answer='cancel';
globalThis.Hooks={once:(event,fn)=>callbacks.set(event,fn),on:()=>{},off:()=>{}};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(o){this.options=o;}async render(){this.rendered=true;return this._renderHTML();}},
  DialogV2:{wait:async o=>{dialogs.push(o);return o.buttons.find(b=>b.action===answer).callback();}}}}};
const gm={id:'gm',isGM:true},alice={id:'alice',isGM:false};
const settings={playerAccessEnabled:false,compendiumPackIds:'world.old'};
const quest={getFlag:(mod,key)=>mod===MOD?({private:true,source:{id:'QUEST-TEST-WELL',entity_type:'Objective',name:'[TEST] The Old Well',objective_kind:'quest',status:'approved',version:'1',provenance:{sources:['[TEST]']},visibility:'reveal_gated',refs:[],public_summary:'',source:{},objectives:[{key:'a',goal:'[TEST] Look down the well',visibility:'player'}],locations:[],parameters:{},outcomes:{}},
   state:{status:'Hidden',scope:'party',actorId:null,revealed:false,objectiveReveal:[],progress:{},partyNotes:'',gmNotes:'',rewardRecorded:false}})[key]:null,
  testUserPermission:u=>u.isGM};
const module={active:true,api:null};const actors=[];actors.get=()=>null;
globalThis.game={user:gm,settings:{register:()=>{},get:(m,k)=>settings[k],set:async(m,k,v)=>{sets.push([k,v]);settings[k]=v;}},journal:[quest],actors,users:[gm],modules:{get:id=>id===MOD?module:null}};
globalThis.document={querySelectorAll:()=>[]};
globalThis.ui={actors:{element:null},notifications:{info:m=>notes.push(['info',m]),error:m=>notes.push(['error',m])}};
const origError=console.error;console.error=()=>{};
await import('../scripts/main.mjs');
callbacks.get('init')();callbacks.get('ready')();
const app=await module.api.open();
// A GM Setup form as the GM left it: what is ticked/typed, not yet saved.
const setupForm=({access,packs})=>({querySelector:sel=>sel==='#ag-player-access'?{checked:access}:sel==='#ag-compendium-packs'?{value:packs}:null});
const reset=()=>{sets.length=0;notes.length=0;dialogs.length=0;settings.playerAccessEnabled=false;settings.compendiumPackIds='world.old';game.user=gm;};

test('header: brand, then version, then Help only (0.17.0, QL-03); tabs are typed, labelled tabs with arrow keys; GM tabs last',async()=>{
 reset();app.tab='party';const html=await app.render();
 const head=html.slice(html.indexOf('<header class="ag-header"'),html.indexOf('</header>'));
 assert.match(head,/<h1><span class="ag-header__brand">Ashen Gate<\/span> \| Quest Log<\/h1>/);
 const at=k=>head.indexOf(k);
 assert.ok(at('ag-version')<at('data-action="help"'),'version, Help');
 assert.doesNotMatch(head,/toggle-overlay|<p>|data-action="(?!help)/,'no subtitle, no other header control');
 // QL-04 The overlay toggle is at the right end of the Party / Individual toolbar.
 assert.match(html,/<div class="ag-toolbar agq-toolbar">[\s\S]*id="ag-player-filter"[\s\S]*id="ag-quest-count"[\s\S]*<div class="ag-toolbar__end"><button type="button" data-action="toggle-overlay" class="ag-btn ag-btn--ghost ag-btn--sm"[^>]*><i class="fa-solid fa-list-check" aria-hidden="true"><\/i> Show objectives overlay<\/button><\/div><\/div>\s*<div class="ag-split agq-split" data-ag-scroll="split:party">/);
 // On Party the character select sits in the Character notes heading; on Individual it is in the toolbar.
 assert.doesNotMatch(html.slice(0,html.indexOf('agq-split')),/id="ag-actor"/);
 assert.match(head,/data-action="help" class="ag-btn ag-btn--ghost ag-btn--sm"/);
 assert.match(head,new RegExp(String.raw`<span class="ag-version">v${MODULE_VERSION_RE}<\/span>`));
 assert.match(html,/<nav class="ag-tabs ag-tabs--scroll" role="tablist"/);
 const tabs=[...html.matchAll(/<button type="button" role="tab" id="agq-tab-(\w+)" data-tab="\1" aria-selected="(true|false)" aria-controls="agq-panel" tabindex="(0|-1)" class="([^"]*)">/g)].map(m=>[m[1],m[2],m[4],m[3]]);
 assert.deepEqual(tabs.map(t=>t[0]),['party','individual','journal','board','quests','setup']);
 assert.deepEqual(tabs.map(t=>t[1]),['true','false','false','false','false','false']);
 assert.ok(tabs.slice(4).every(t=>t[2].includes('ag-tab--gm')));
 assert.ok(!tabs[2][2].includes('ag-tab--gm')&&!tabs[3][2].includes('ag-tab--gm'),'the Journal and Bounty Board tabs are for players too');
 assert.deepEqual(tabs.map(t=>t[3]),['0','-1','-1','-1','-1','-1'],'one Tab stop on the tab row');
 assert.match(html,/<div class="agq-panel" id="agq-panel" role="tabpanel" aria-labelledby="agq-tab-party">/);
 assert.doesNotMatch(html,/<button\b[^>]*\stitle=/,'no native title tooltips');
 assert.doesNotMatch(html,/<footer class="ag-footer[^"]*"><span>/,'the permission strip is a notice now, not a footer');
 assert.doesNotMatch(html,/ag-notice ag-notice--info/,'QL-12: the GM notice moved to Help');
});
test('players do not see GM tabs or the GM notice',async()=>{
 reset();settings.playerAccessEnabled=true;game.user=alice;app.tab='party';
 const html=await app.render();
 assert.doesNotMatch(html,/data-tab="quests"|data-tab="setup"|ag-notice--info/);
 assert.match(html,/No quests yet/);
 game.user=gm;
});
test('D4: GM Setup has one Save Changes footer; Player Access has no save of its own',async()=>{
 reset();app.tab='setup';const html=await app.render();
 assert.match(html,/<footer class="ag-footer"><button type="button" data-action="cancel-setup" class="ag-btn ag-btn--ghost">Cancel<\/button><span class="ag-footer__status" role="status"><\/span><button type="button" data-action="save-setup" class="ag-btn ag-btn--primary">Save Changes<\/button><\/footer>/);
 assert.doesNotMatch(html,/save-player-access|save-pack-ids/);
 assert.match(html,/<input type="checkbox" id="ag-player-access" >/,'checkbox carries no action: ticking it saves nothing');
});
test('D4: Save Changes writes Player Access (and only what changed)',async()=>{
 reset();
 await app.action({dataset:{action:'save-setup'}},setupForm({access:true,packs:'world.old'}));
 assert.deepEqual(sets,[['playerAccessEnabled',true]]);
 assert.equal(notes.at(-1)[1],'GM Setup saved.');
});
test('D4: Save Changes saves pack IDs with Player Access and says to reload',async()=>{
 reset();
 await app.action({dataset:{action:'save-setup'}},setupForm({access:false,packs:'world.quests, world.more'}));
 assert.deepEqual(sets,[['compendiumPackIds','world.quests,world.more']]);
 assert.match(notes.at(-1)[1],/Reload Foundry/);
});
test('D4: a bad pack ID saves nothing, not even Player Access',async()=>{
 reset();
 await app.action({dataset:{action:'save-setup'}},setupForm({access:true,packs:'not a pack'}));
 assert.deepEqual(sets,[]);assert.equal(notes.at(-1)[0],'error');
});
test('D4: Cancel saves nothing',async()=>{
 reset();
 await app.action({dataset:{action:'cancel-setup'}},setupForm({access:true,packs:'world.new'}));
 assert.deepEqual(sets,[]);
});
test('D4: a player cannot save GM Setup, through the window or the API',async()=>{
 reset();settings.playerAccessEnabled=true;game.user=alice;
 await app.action({dataset:{action:'save-setup'}},setupForm({access:false,packs:''}));
 assert.deepEqual(sets,[]);assert.match(notes.at(-1)[1],/GM permission/);
 await assert.rejects(()=>module.api.playerAccess.setEnabled(false),/GM permission/);
 assert.equal(settings.playerAccessEnabled,true);
 game.user=gm;
});
test('editor: Cancel bottom-left, Save bottom-right; Delete quest sits in the editor header, away from Save',async()=>{
 reset();app.tab='quests';app.gmId='QUEST-TEST-WELL';
 const html=await app.render();
 const head=html.slice(html.indexOf('<header class="agq-edit__head"'),html.indexOf('</header>',html.indexOf('agq-edit__head')));
 assert.match(head,/\[TEST\] The Old Well/);assert.match(head,/data-action="delete" class="ag-btn ag-btn--danger ag-btn--sm"><i class="fa-solid fa-trash" aria-hidden="true"><\/i> Delete quest…/);
 // 0.15.0 One sticky save bar for the whole quest: Cancel left, Save changes right.
 const footers=[...html.matchAll(/<footer class="ag-footer agq-savebar">([\s\S]*?)<\/footer>/g)].map(m=>m[1]);
 assert.equal(footers.length,1);
 assert.match(footers[0],/^<button type="button" data-action="cancel-edit" class="ag-btn ag-btn--ghost">Cancel<\/button><span class="ag-footer__status" role="status" data-source-status>No unsaved changes<\/span><button type="button" data-action="save-quest" class="ag-btn ag-btn--primary">Save changes<\/button>$/);
 assert.doesNotMatch(footers[0],/data-action="delete"|remove-assignment/);
 assert.match(html,/<label class="ag-field">Permanent ID<input id="ag-src-id"/);
 assert.match(html,/class="ag-form-grid"/);
 // 0.17.0 QL-05: the bulk row sits full width under the toolbar; the list column keeps only the hint line.
 assert.match(html,/<\/div><\/div><div class="agq-bulk" id="ag-gm-bulk" role="group" aria-label="Bulk actions" hidden><\/div><div class="ag-split agq-split" data-ag-scroll="split:gm"><aside class="ag-split__list agq-list" aria-label="Quests" data-ag-scroll="gm-list"><div class="agq-bulk agq-bulk--idle" id="ag-gm-bulkhint">[\s\S]*<div id="ag-gm-cards">/);
 // QL-12 The GM notice is in Help now, not on every editor view.
 assert.doesNotMatch(html,/ag-notice--info/);
});
test('editor Cancel with unsaved changes asks first; Keep editing keeps them, Discard drops them',async()=>{
 reset();app.tab='quests';app.unsavedSource=true;answer='cancel';
 await app.action({dataset:{action:'cancel-edit'}},null);
 assert.deepEqual(dialogs[0].buttons.map(b=>b.label),['Keep editing','Discard changes']);
 assert.equal(app.unsavedSource,true);
 answer='confirm';await app.action({dataset:{action:'cancel-edit'}},null);
 assert.equal(app.unsavedSource,false);assert.equal(app.gmId,'QUEST-TEST-WELL');
 answer='cancel';
});
test('Delete assignment asks in red first; Cancel deletes nothing',async()=>{
 reset();answer='cancel';
 await app.action({dataset:{action:'remove-assignment',id:'ASSIGN-TEST-ONE'}},null);
 assert.equal(dialogs.length,1);assert.ok(dialogs[0].classes.includes('ag-dialog--danger'));
 assert.deepEqual(dialogs[0].buttons.map(b=>b.label),['Cancel','Delete assignment']);
 assert.equal(notes.length,0,'nothing removed, no error');
});
test('Clear filters puts the Quests list back to every quest',async()=>{
 reset();app.qv={...app.qv,search:'zzz',status:'Failed'};
 await app.action({dataset:{action:'clear-filters'}},null);
 assert.equal(app.qv.search,'');assert.equal(app.qv.status,'all');
 console.error=origError;
});
test('0.11.0/0.15.0: Item rewards sit in the Rewards section, before Campaign status and the GM notes assignments; api.rewards is GM only',async()=>{
 reset();app.tab='quests';app.gmId='QUEST-TEST-WELL';
 const html=await app.render();
 const sec=k=>html.indexOf(`data-section="${k}"`),rewards=html.indexOf('<section class="agq-rewards ag-section" data-reward-zone>'),assign=html.indexOf('id="ag-assignment-json"'),bar=html.indexOf('agq-savebar');
 const order=['basics','audience','objectives','rewards','status','gmnotes','json','assignments'];
 assert.deepEqual(order.map(sec).map((x,i,a)=>x>0&&(i===0||x>a[i-1])),order.map(()=>true),'sections in order');
 // 0.17.0 QL-02: assignments have their own section after the save bar (they save on their own); no fold inside a fold.
 assert.ok(rewards>sec('rewards')&&rewards<sec('status')&&assign>sec('assignments')&&sec('assignments')>bar,'rewards in Rewards, assignments in their own section after Save changes');
 assert.doesNotMatch(html,/agq-advanced/);
 assert.match(html,/data-section="rewards"><summary class="ag-fold__summary"><span class="ag-fold__title">Rewards<\/span><span class="ag-fold__hint">Item rewards save as you change them<\/span>/);
 assert.match(html,/<footer class="ag-footer agq-assign__footer"><button type="button" data-action="cancel-assignment" class="ag-btn ag-btn--ghost">Cancel<\/button><span class="ag-footer__status" role="status" data-assign-status>New assignment<\/span><button type="button" data-action="save-assignment" class="ag-btn">/);
 assert.match(html,/No item rewards yet/);
 assert.match(html,/id="ag-reward-recorded" type="checkbox" > Rewards handled outside Quest Log<\/label>/);
 assert.equal(module.api.rewards.contract,'ag-quest-rewards/1');
 assert.deepEqual(await module.api.rewards.list('QUEST-TEST-WELL'),[]);
 game.user=alice;
 await assert.rejects(()=>module.api.rewards.list('QUEST-TEST-WELL'),/GM only\./);
 await assert.rejects(()=>module.api.rewards.addFromDrop('QUEST-TEST-WELL',{type:'Item',uuid:'Item.x'}),/GM only\./);
 game.user=gm;
});
test('0.13.1: Character Hub level backups are left out of both character pickers',async()=>{
 reset();const mk=(id,name,flags={})=>({id,name,flags,testUserPermission:u=>u.isGM||u.id==='alice'});
 actors.push(mk('aria','[TEST] Aria'),mk('ariaL2','[TEST] Aria - level 2',{'ashen-gate-character-hub':{levelBackup:{fromLevel:2}}}));
 game.users.push(alice);
 try{
  const select=(h,id)=>{const at=h.indexOf(`<select id="${id}"`);assert.ok(at>=0,id);return h.slice(at,h.indexOf('</select>',at));};
  app.tab='individual';app.actorId=null;let html=await app.render();
  assert.match(select(html,'ag-actor'),/value="aria"/);assert.doesNotMatch(select(html,'ag-actor'),/ariaL2|level 2/);
  app.tab='quests';app.gmId='QUEST-TEST-WELL';html=await app.render();
  assert.match(select(html,'ag-state-actor'),/value="aria"/);assert.doesNotMatch(select(html,'ag-state-actor'),/ariaL2|level 2/);
 }finally{actors.length=0;game.users.splice(game.users.indexOf(alice),1);}
});
