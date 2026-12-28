import assert from 'node:assert/strict';
import test from 'node:test';
import {pathToFileURL,fileURLToPath} from 'node:url';
import path from 'node:path';
import { readFileSync as readManifestFile } from 'node:fs';
import {readFileSync as readJsonForHelp} from 'node:fs';
const helpTitle=()=>JSON.parse(readJsonForHelp(new URL('../module.json',import.meta.url),'utf8')).title.split('| ').pop()+' Help'; // the module's own name, one place
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');
const hooks={},errors=[],values={partyRoster:['a'],libraryData:{schema:'ag-ledger/0.1',recipes:[],materials:[]}};
let moduleApi=null;let prompts=[],renderCount=0;
const gm={id:'gm',isGM:true,name:'GM'},player={id:'u1',isGM:false,name:'Player'};
const actors=[{id:'a',name:'Alpha',type:'character',hasPlayerOwner:true,items:[],testUserPermission:()=>true},
 {id:'b',name:'Bravo',type:'character',hasPlayerOwner:true,items:[],testUserPermission:()=>false}];
const aDict={contents:actors,get:id=>actors.find(a=>a.id===id)};
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
globalThis.foundry={applications:{api:{ApplicationV2:class{async _prepareContext(){return {};}render(){renderCount++;this.rendered=true;return this;}},HandlebarsApplicationMixin:x=>x,DialogV2:{wait:async(opts)=>{prompts.push(opts);return false;},prompt:async(opts)=>{prompts.push(opts);}}}},utils:{escapeHTML:esc}};
globalThis.Hooks={once:(n,f)=>hooks[n]=f,on:()=>{}};
globalThis.ui={notifications:{info:()=>{},error:x=>errors.push(x)}};
const moduleObj={get api(){return moduleApi},set api(v){moduleApi=v},active:true};
globalThis.game={user:gm,users:{contents:[gm,player]},actors:aDict,items:{contents:[]},modules:{get:id=>id==='ashen-gate-profession-ledger'?moduleObj:undefined},settings:{register:()=>{},registerMenu:()=>{},get:(id,key)=>values[key],set:async(id,key,v)=>values[key]=v}};
const entry=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../scripts/main.js');
await import(pathToFileURL(entry));hooks.init();hooks.ready();
const app=moduleApi.open({view:'gm'});
const twoInputs=[{dataset:{rosterActor:'a'},checked:true},{dataset:{rosterActor:'b'},checked:false}];
const saveButton={disabled:true};const stateText={textContent:''};
app.element={querySelectorAll:s=>s==='[data-roster-actor]'||s==='[data-roster-actor]:checked'?twoInputs.filter(x=>s==='[data-roster-actor]'||x.checked):[],
 querySelector:s=>s==='[data-action="roster-save"]'?saveButton:s==='[data-agl-roster-status]'?stateText:null};

test('GM Setup owns roster, access and tool mapping only; standard header/footer',async()=>{
 const html=(await app._prepareContext({})).html;
 assert.match(html,/<header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate<\/span> \| Profession Ledger<\/h1>/);
 assert.match(html,new RegExp(String.raw`<span class="ag-version">v${MODULE_VERSION_RE}<\/span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"><\/i> Help<\/button>`),'version, then Help (ghost, small) on the right');
 assert.doesNotMatch(html.slice(0,html.indexOf('</header>')),/Alpha|Beta/,'no Alpha/Beta in the window header');
 assert.match(html,/<nav class="ag-tabs ag-tabs--scroll" role="tablist"/);
 assert.match(html,/role="tab" id="agl-tab-individual" aria-controls="agl-panel" data-action="tab" data-id="individual" class="" aria-selected="false" tabindex="-1">Individual/);
 assert.match(html,/role="tab" id="agl-tab-assign" aria-controls="agl-panel" data-action="tab" data-id="assign" class="ag-tab--gm" aria-selected="false" tabindex="-1">Assign<\/button><button type="button" role="tab" id="agl-tab-gm" aria-controls="agl-panel" data-action="tab" data-id="gm" class="active ag-tab--gm" aria-selected="true" tabindex="0">GM Setup<\/button><\/nav><main class="agl-main" id="agl-panel" role="tabpanel" aria-labelledby="agl-tab-gm"/,'GM-only tabs last, GM Setup at the end');
 assert.match(html,new RegExp(String.raw`v${MODULE_VERSION_RE}`));
 assert.match(html,/data-id="gm"/);
 assert.match(html,/data-action="help"/);
 assert.match(html,/data-action="roster-save"/);
 assert.doesNotMatch(html,/data-action="demo"/);
 assert.doesNotMatch(html,/Developer Tools — experimental/);
 assert.match(html,/data-action="roster-save"/);
 assert.doesNotMatch((await (app.view='party',app._prepareContext({}))).html,/data-action="demo"|data-action="import"|data-action="manager"/);
});

test('Recipe Catalog tab: GM gets the Manager shortcut and the Advanced import, players do not',async()=>{
 app.view='catalog';
 let html=(await app._prepareContext({})).html;
 // 0.26.0 (PL-05): the older Ledger import is a closed fold at the end, a kit file button (keyboard reachable).
 assert.match(html,/<details class="ag-fold" data-ag-fold-key="catalog-import"><summary class="ag-fold__summary"><span class="ag-fold__title">Advanced: import here, or use General Manager<\/span><\/summary>/);
 assert.match(html,/<span class="ag-file" data-agl-file="catalog"><button type="button" class="ag-btn" data-ag-file-button>.*Import Ledger recipe\/material JSON…<\/button>/);
 assert.ok(html.indexOf('catalog-import')>html.indexOf('agl-no-matches'),'after the recipe list');
 assert.match(html,/data-action="manager" disabled/,'Missing optional Manager has truthful disabled button');
 game.user=player;app.view='catalog';
 html=(await app._prepareContext({})).html;
 assert.doesNotMatch(html,/Advanced: import|data-agl-file|data-action="manager"|data-id="gm"/);
 game.user=gm;
});

test('editing roster is explicit; cancelled navigation retains changes',async()=>{
 app.view='gm';twoInputs[1].checked=true;app._rememberRosterDraft();
 assert.equal(app.rosterDirty,true);
 assert.equal(saveButton.disabled,false);
 assert.equal(stateText.textContent,'Unsaved party changes');
 await app._click('tab','party');
 assert.equal(app.view,'gm');
 assert.equal(app.rosterDirty,true);
 assert.equal(prompts.length,1);
 assert.deepEqual(values.partyRoster,['a']);
 assert.match(prompts[0].window.title,/Discard/);
 assert.deepEqual(prompts[0].buttons.map(b=>b.label),['Keep editing','Discard changes']);assert.ok(prompts[0].classes.includes('ag-dialog--danger'));
});

test('confirmed roster save preserves world IDs and leaves other catalog state alone',async()=>{
 twoInputs[1].checked=true;
 await app._click('roster-save');
 assert.deepEqual(values.partyRoster,['a','b']);
 assert.equal(app.rosterDirty,false);
 assert.deepEqual(values.libraryData.recipes,[]);
 assert.equal(app.view,'gm');
});

test('Help opens as a dialog with one Close button and the kit classes; the view stays put',async()=>{
 await app._click('tab','catalog');assert.equal(app.view,'catalog');
 prompts.length=0;
 await app._click('help');assert.equal(app.view,'catalog');
 const help=prompts.at(-1);
 assert.equal(help.ok.label,'Close');
 assert.ok(help.classes.includes('ag-app')&&help.classes.includes('ag-dialog'));
 assert.equal(help.window.title,helpTitle());
 assert.match(help.content,/Recipe Catalog/);
});

test('player cannot force GM Setup through UI or public API, and never sees secret controls',async()=>{
 game.user=player;
 moduleApi.open({view:'gm',demo:true});
 assert.equal(app.view,'individual');
 const playerHtml=(await app._prepareContext({})).html;
 assert.doesNotMatch(playerHtml,/data-id="gm"|data-action="import"|Developer Tools|data-action="roster-save"/);
 await app._click('tab','gm');assert.equal(app.view,'individual');
 app.view='roster';assert.doesNotMatch((await app._prepareContext({})).html,/data-roster-actor/);
 assert.ok(errors.some(e=>String(e).includes('GM only')));
 prompts.length=0;await app._click('help');
 const help=prompts.at(-1).content;
 assert.match(help,/Recipe Catalog/);
 assert.doesNotMatch(help,/GM Setup|Assign|Gathering nodes|History \(GM\)|GM: XP|draft/,'player Help carries no GM-only steps');
});
