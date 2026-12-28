import test from 'node:test';import assert from 'node:assert/strict';
// Strain (moved from Skill Trees 0.15.0). Pure rules (strain.mjs) and the api.strain door with mocked Foundry globals: proves logic, not the live UI.
import {DEFAULT_CONFIG,defaultConfig,validateConfig,normalizeConfig,bandFor,chanceFor,applyChange,normalizeState,restRecovery,summarize,STRAIN_SCOPE,STRAIN_HISTORY_LIMIT} from '../scripts/strain.mjs';
import {readFileSync as readJsonForHelp} from 'node:fs';
const helpTitle=()=>JSON.parse(readJsonForHelp(new URL('../module.json',import.meta.url),'utf8')).title.split('| ').pop()+' Help'; // the module's own name, one place

const SRC={module:'ashen-gate-test',kind:'hazard',ref:'LOC-TEST-PIT'};
const add=(state,amount,extra={})=>applyChange(state,null,{op:'add',amount,source:SRC,reason:'[TEST] hazard',...extra});

test('defaults: the spec schedule, neutral band names, no maximum, long rest 1',()=>{
  assert.deepEqual([...DEFAULT_CONFIG.backfire_schedule],[0,5,10,20,25,35,50,60,75,90,100]);
  assert.deepEqual(DEFAULT_CONFIG.bands.map(b=>b.label),['Band 0','Band 1','Band 2','Band 3','Band 4','Band 5','Band 6']);
  assert.equal(DEFAULT_CONFIG.hard_max,null);assert.deepEqual({...DEFAULT_CONFIG.rest_recovery},{long:1,short:0});
  assert.deepEqual(validateConfig(defaultConfig()).errors,[]);
});
test('bands and chance follow the schedule; 10 and above is 100%, not capped at 10',()=>{
  const c=defaultConfig();
  assert.deepEqual([0,1,2,3,4,5,6,7,8,9,10].map(v=>chanceFor(c,v)),[0,5,10,20,25,35,50,60,75,90,100]);
  assert.equal(chanceFor(c,14),100);assert.equal(bandFor(c,14).label,'Band 6');assert.equal(bandFor(c,2).label,'Band 1');
  assert.equal(chanceFor(c,4,-10),15,'modifiers add percentage points');
  assert.equal(chanceFor(c,10,-50),100,'modifiers cannot prevent the guarantee by default');
  assert.equal(chanceFor({...c,allow_prevention_at_guarantee:true},10,-50),50,'unless the config allows it');
  assert.equal(chanceFor(c,1,-50),0);
});
test('add / remove / set: source and reason required, remove stops at 0, history capped',()=>{
  let {state,result}=add({},3);assert.equal(state.value,3);assert.deepEqual([result.from,result.to,result.delta],[0,3,3]);
  assert.equal(state.history[0].source.kind,'hazard');assert.equal(state.history[0].reason,'[TEST] hazard');
  ({state,result}=applyChange(state,null,{op:'remove',amount:5,source:{module:'ashen-gate-test',kind:'consumable'},reason:'[TEST] tonic'}));
  assert.equal(state.value,0);assert.equal(result.delta,-3);
  const again=applyChange(state,null,{op:'remove',amount:1,source:SRC,reason:'x'});assert.equal(again.result.changed,false,'nothing to remove: no write');
  ({state}=applyChange(state,null,{op:'set',amount:12,source:{module:'ashen-gate-test',kind:'gm'},reason:'[TEST] GM set'}));assert.equal(state.value,12,'no cap at 10');
  assert.throws(()=>add(state,2,{source:null}),/source/);
  assert.throws(()=>add(state,2,{reason:' '}),/reason/);
  assert.throws(()=>add(state,0),/whole number/);assert.throws(()=>add(state,1.5),/whole number/);
  assert.throws(()=>applyChange(state,null,{op:'set',amount:-1,source:SRC,reason:'x'}),/0 or more/);
  assert.throws(()=>applyChange(state,null,{op:'drain',amount:1,source:SRC,reason:'x'}),/add, remove or set/);
  for(let i=0;i<40;i++)({state}=add(state,1));
  assert.equal(state.history.length,STRAIN_HISTORY_LIMIT);assert.equal(state.value,52);
});
test('the same opId twice changes nothing (no double charge)',()=>{
  let {state}=add({},2,{opId:'op-1'});
  const second=add(state,2,{opId:'op-1'});
  assert.equal(second.result.duplicate,true);assert.equal(second.state.value,2);assert.equal(second.state.history.length,1);
});
test('hard_max: excess is recorded as overflow, never silently lost',()=>{
  const c={...defaultConfig(),hard_max:12};
  const {state,result}=applyChange({value:11},c,{op:'add',amount:3,source:SRC,reason:'x'});
  assert.equal(state.value,12);assert.equal(result.overflow,2);assert.equal(state.history.at(-1).overflow,2);
  const over=applyChange({value:15},c,{op:'add',amount:1,source:SRC,reason:'x'});
  assert.equal(over.state.value,15,'a value already above a lowered maximum is not pushed down');assert.equal(over.result.overflow,1);
});
test('config check: gaps, overlaps, decreasing schedule, open band and unknown fields',()=>{
  const ok=validateConfig({schema:'ag-strain-config/0.1',bands:[{from:0,to:4,label:'[TEST] Calm'},{from:5,to:null,label:'[TEST] Frayed'}]});
  assert.deepEqual(ok.errors,[]);assert.equal(ok.config.backfire_schedule.length,11,'missing fields take the defaults');
  const bad=validateConfig({schema:'ag-strain-config/0.1',backfire_schedule:[0,50,20],bands:[{from:0,to:1,label:'A'},{from:3,to:null,label:''}],hard_max:0,rest_recovery:{long:-1,short:0},extra:1});
  assert.ok(bad.errors.some(e=>/not go down/.test(e)));assert.ok(bad.errors.some(e=>/from must be 2/.test(e)));
  assert.ok(bad.errors.some(e=>/label/.test(e)));assert.ok(bad.errors.some(e=>/hard_max/.test(e)));assert.ok(bad.errors.some(e=>/rest_recovery/.test(e)));
  assert.ok(bad.warnings.some(w=>/extra/.test(w)));assert.equal(bad.config,null);
  assert.ok(validateConfig({schema:'ag-strain-config/0.1',bands:[{from:0,to:9,label:'A'}]}).errors.some(e=>/open-ended/.test(e)));
  assert.ok(validateConfig({schema:'wrong'}).errors.length);
  assert.deepEqual(normalizeConfig({schema:'broken',bands:'x'}),defaultConfig(),'a broken stored config reads as the defaults');
});
test('rest recovery and display summary',()=>{
  const c=defaultConfig();
  assert.equal(restRecovery(c,'long'),1);assert.equal(restRecovery(c,'short'),0);assert.equal(restRecovery(c,'long',-5),0);
  assert.deepEqual(summarize(c,{value:10}),{value:10,band:{label:'Band 6',from:10,to:null},chance:100,guaranteed:true,normalUseBackfires:true,guaranteeAt:10,hardMax:null});
  assert.equal(summarize(c,{value:9}).normalUseBackfires,false);
  assert.deepEqual(normalizeState({value:-3,history:'x'}),{value:0,history:[]});
});

// ---- Runtime: api.strain with mocked Foundry ----
class FakeApplication {static DEFAULT_OPTIONS={};constructor(options={}){this.options=options;}render(){return this;}async _prepareContext(){return {};}}
const oneTime=new Map(),hooks=new Map(),called=[],saved=new Map();
globalThis.Hooks={once:(e,fn)=>oneTime.set(e,fn),on:(e,fn)=>hooks.set(e,[...(hooks.get(e)??[]),fn]),callAll:(e,data)=>called.push([e,data])};
const setProperty=(obj,path,value)=>{const keys=path.split('.');let o=obj;for(const k of keys.slice(0,-1))o=o[k]??={};o[keys.at(-1)]=value;};
globalThis.foundry={applications:{api:{ApplicationV2:FakeApplication,HandlebarsApplicationMixin:B=>B,DialogV2:{confirm:async()=>true}}},utils:{escapeHTML:x=>String(x),randomID:()=>'r'}};
const MOD='ashen-gate-cinders';
const gm={id:'gm',isGM:true,name:'GM'},owner={id:'u1',isGM:false,name:'Owner'},other={id:'u2',isGM:false,name:'Other'};
const updates=[];
const actorOf=id=>({id,name:`[TEST] ${id}`,type:'character',flags:{},items:[],
  get isOwner(){return game.user.isGM||game.user.id==='u1';},testUserPermission:(u,l)=>u.isGM||u.id==='u1',
  // Like Foundry: the update is applied, then updateActor fires on every client with the change.
  async update(data){updates.push(data);const diff={};for(const [k,v] of Object.entries(data)){setProperty(this,k,structuredClone(v));setProperty(diff,k,v);}
    for(const fn of hooks.get('updateActor')??[])fn(this,diff);return this;}});
const hero=actorOf('hero'),villain=actorOf('villain');
globalThis.game={modules:new Map([[MOD,{id:MOD,active:true}]]),i18n:{localize:x=>x},journal:{contents:[]},
  settings:{register:()=>{},registerMenu:()=>{},get:(_m,k)=>saved.has(k)?saved.get(k):(k==='playerAccessEnabled'?true:undefined),set:async(_m,k,v)=>{saved.set(k,v);return v;}},
  items:{contents:[]},actors:{contents:[hero,villain],get(id){return this.contents.find(a=>a.id===id)??null;}},
  user:gm,users:{contents:[gm,owner,other],get:id=>[gm,owner,other].find(u=>u.id===id),activeGM:gm},socket:{on:()=>{},emit:()=>{}}};
globalThis.ui={actors:null,notifications:{info:()=>{},error:()=>{}}};
await import('../scripts/main.mjs');
oneTime.get('init')();oneTime.get('ready')();
const strain=game.modules.get(MOD).api.strain;
const restMessage=(id,type,author=owner,actorId='hero')=>({id,type:'rest',system:{type},speaker:{actor:actorId},author});
const fire=async(event,...args)=>{for(const fn of hooks.get(event)??[])await fn(...args);};

test('api.strain: contract, GM writes into its own flag scope with one update, hook fires',async()=>{
  game.user=gm;updates.length=0;called.length=0;
  assert.equal(strain.contract,'ag-strain/1');assert.equal(strain.scope,STRAIN_SCOPE);
  const r=await strain.add(hero,4,{source:{module:'ashen-gate-test',kind:'crafting',ref:'REC-TEST-1'},reason:'[TEST] mishap',opId:'op-a'});
  assert.deepEqual([r.from,r.to],[0,4]);
  assert.equal(updates.length,1);assert.deepEqual(Object.keys(updates[0]),['flags.ashen-gate-strain.state'],'the same own scope as Skill Trees 0.15.0 used: no data change');
  assert.equal(hero.flags['ashen-gate-strain'].state.value,4);assert.equal(hero.flags[MOD],undefined);assert.equal(hero.flags['ashen-gate-skill-trees'],undefined);
  assert.deepEqual(called.at(-1),['ashenGateStrain.changed',{actorId:'hero',from:0,to:4,source:{module:'ashen-gate-test',kind:'crafting',ref:'REC-TEST-1'},opId:'op-a'}]);
  await strain.add(hero,4,{source:{module:'ashen-gate-test',kind:'crafting'},reason:'[TEST] retry',opId:'op-a'});
  assert.equal(strain.get(hero).value,4,'retry with the same opId does not charge twice');assert.equal(updates.length,1);
});
test('api.strain: owner reads, others refused; players can never write',async()=>{
  game.user=owner;
  assert.equal(strain.get(hero).value,4);assert.equal(strain.get(hero).band.label,'Band 2');assert.equal(strain.get(hero).chance,25);
  assert.equal(strain.history(hero).length,1);
  await assert.rejects(strain.add(hero,1,{source:{module:'ashen-gate-test',kind:'hazard'},reason:'x'}),/GM only/);
  await assert.rejects(strain.set(hero,0,{source:{module:'ashen-gate-test',kind:'gm'},reason:'x'}),/GM only/);
  game.user=other;assert.throws(()=>strain.get(hero),/Actor access denied/);assert.throws(()=>strain.history(hero),/Actor access denied/);
  game.user=gm;
});
test('two quick adds both count (one change at a time per character)',async()=>{
  game.user=gm;
  await Promise.all([strain.add(villain,2,{source:{module:'ashen-gate-test',kind:'hazard'},reason:'a'}),strain.add(villain,3,{source:{module:'ashen-gate-test',kind:'hazard'},reason:'b'})]);
  assert.equal(strain.get(villain).value,5);
});
test('long rest removes 1 once per rest message; short rest 0; foreign author ignored',async()=>{
  game.user=gm;
  await fire('createChatMessage',restMessage('m1','long'));
  assert.equal(strain.get(hero).value,3);
  const last=strain.history(hero).at(-1);assert.equal(last.source.kind,'rest_long');assert.equal(last.reason,'Long rest');
  await fire('createChatMessage',restMessage('m1','long'));assert.equal(strain.get(hero).value,3,'same message twice: once');
  await fire('createChatMessage',restMessage('m2','short'));assert.equal(strain.get(hero).value,3,'short rest recovers 0 by default');
  await fire('createChatMessage',restMessage('m3','long',other));assert.equal(strain.get(hero).value,3,'author does not own the character');
  await fire('createChatMessage',{id:'m4',type:'base',system:{},speaker:{actor:'hero'},author:owner});assert.equal(strain.get(hero).value,3);
  game.user=owner;await fire('createChatMessage',restMessage('m5','long'));game.user=gm;
  assert.equal(strain.get(hero).value,3,'only the GM client applies recovery');
});
test('config import: preview, import, skip identical, reject bad, reset; GM only; never touches character Strain',async()=>{
  game.user=gm;
  const file={schema:'ag-strain-config/0.1',bands:[{from:0,to:4,label:'[TEST] Calm'},{from:5,to:null,label:'[TEST] Frayed'}],rest_recovery:{long:2,short:1}};
  assert.equal(strain.previewConfigImport(file).rows[0].action,'update');
  const r=await strain.importConfig(file);assert.deepEqual(r.updated,['STRAIN-CONFIG']);
  assert.equal(strain.get(hero).band.label,'[TEST] Calm');assert.equal(strain.get(hero).value,3);
  assert.equal(strain.previewConfigImport(file).rows[0].action,'skip');
  assert.equal((await strain.importConfig(file)).skipped.length,1);
  const bad=await strain.importConfig({schema:'ag-strain-config/0.1',backfire_schedule:[50,10]});assert.equal(bad.failed.length,1);
  assert.equal(strain.config().rest_recovery.long,2,'a failed import leaves the config alone');
  game.user=owner;assert.throws(()=>strain.previewConfigImport(file),/GM only/);await assert.rejects(strain.importConfig(file),/GM only/);
  assert.equal(strain.config().bands[0].label,'[TEST] Calm','players can read the config for display');
  game.user=gm;await strain.resetConfig();assert.equal(strain.config().bands[0].label,'Band 0');
});
test('Strain bar: fills to the guarantee point, then shows how far past it', async () => {
  const {strainBar} = await import('../scripts/main.mjs');
  const base = {band: {label: 'Band 3'}, chance: 35, guaranteed: false, normalUseBackfires: false, guaranteeAt: 10};
  assert.deepEqual([strainBar({...base, value: 5}).fill, strainBar({...base, value: 5}).label, strainBar({...base, value: 5}).over], [50, '5 / 10', 0]);
  const over = strainBar({...base, value: 13});
  assert.deepEqual([over.fill, over.label, over.over], [100, '13 / 10+', 3]);
  assert.equal(game.modules.get(MOD).api.status().status, 'missing', 'Skill Trees is not in this test world; Strain works anyway');
});

// 0.4.1: Help and confirmations go through the shared ag-dialogs.mjs helper (mocked DialogV2).
test('Help opens through helpDialog with one Close button; Reset to defaults is a danger confirm and Cancel changes nothing',async()=>{
  game.user=gm;
  const api=foundry.applications.api,before=api.DialogV2;
  const app=game.modules.get(MOD).api.open();
  let seen;api.DialogV2={prompt:async o=>{seen=o;}};
  await app._act({dataset:{act:'help'}});
  assert.equal(seen.ok.label,'Close');assert.ok(seen.classes.includes('ag-app'));assert.equal(seen.window.title,helpTitle());
  assert.match(seen.content,/Manage → Cinders \(GM\)/);
  game.user=owner;try{await app._help();}finally{game.user=gm;}
  assert.match(seen.content,/<h3>Push<\/h3>/);
  assert.doesNotMatch(seen.content,/\(GM\)|GM Setup|Manage|Add Strain|Socket count|Lock for players/,'player Help carries no GM-only steps');
  saved.set('strainConfig',{marker:'[TEST] kept'});
  api.DialogV2={wait:async o=>{seen=o;return o.buttons.find(b=>b.action==='cancel').callback();}};
  await app._act({dataset:{act:'strain-reset'}});
  assert.deepEqual(seen.buttons.map(b=>b.label),['Cancel','Reset to defaults']);
  assert.ok(seen.classes.includes('ag-dialog--danger'));assert.equal(seen.window.title,'Reset Strain settings?');
  assert.deepEqual(saved.get('strainConfig'),{marker:'[TEST] kept'},'Cancel leaves the Strain config alone');
  saved.delete('strainConfig');api.DialogV2=before;
});
test('Unbind and Detach are labelled danger confirms with Cancel as the default (kit confirmDanger); no DialogV2.confirm or .input left',async()=>{
  const src=await (await import('node:fs/promises')).readFile(new URL('../scripts/main.mjs',import.meta.url),'utf8');
  assert.match(src,/confirmDanger\(`Unbind [^`]*`,\{title:`Unbind \$\{name\}\?`,yes:'Unbind Cinder'\}\)/);
  assert.match(src,/confirmDanger\(`Detach [^`]*`,\{title:`Detach \$\{x\.name\}\?`,yes:'Detach item'\}\)/);
  assert.match(src,/title:`Push \$\{pv\.powerName\}\?`,yes:'Push'/);
  assert.doesNotMatch(src,/DialogV2\.(confirm|prompt|input)\(/);
});

// ---- 0.5.0: UI standard pass ----
const fs=await import('node:fs/promises');
const hbs=await fs.readFile(new URL('../templates/cinders.hbs',import.meta.url),'utf8');
const kitSequence=html=>[...html.matchAll(/class="([^"{]*)/g)].flatMap(m=>m[1].split(/\s+/)).filter(c=>/^ag-(meter|badge)/.test(c));

test('Strain bar: same tone as Character Hub (warn once a Push can backfire, danger when guaranteed or over) and a full tooltip',()=>{
  return import('../scripts/main.mjs').then(({strainBar})=>{
    const base={band:{label:'[TEST] Band'},guaranteed:false,normalUseBackfires:false,guaranteeAt:10};
    assert.equal(strainBar({...base,value:0,chance:0}).tone,'');
    assert.equal(strainBar({...base,value:4,chance:25}).tone,'warn');
    assert.equal(strainBar({...base,value:10,chance:100,guaranteed:true}).tone,'danger');
    const over=strainBar({...base,value:13,chance:100,guaranteed:true,normalUseBackfires:true});
    assert.deepEqual([over.tone,over.now,over.over],['danger',10,3]);
    assert.equal(over.tip,'Strain 13 / 10+: [TEST] Band. Backfire on a Push from here: 100% (guaranteed). Every use of a Cinder power backfires at this Strain.');
  });
});
test('Strain row uses the same kit meter and badge markup as Character Hub',async()=>{
  const row=hbs.slice(hbs.indexOf('<div class="agc-strain'),hbs.indexOf('</section>',hbs.indexOf('<div class="agc-strain')));
  assert.deepEqual(kitSequence(row),['ag-meter','ag-meter__track','ag-meter__fill','ag-meter__value','ag-badge','ag-badge--danger']);
  assert.match(row,/role="progressbar"/);assert.match(row,/style="--ag-meter:\{\{bar\.fill\}\}%"/);assert.match(row,/\+\{\{bar\.over\}\} over/);
  let hub=null;try{hub=await fs.readFile(new URL('../../ashen-gate-character-hub/scripts/cinders.mjs',import.meta.url),'utf8');}catch{hub=null;}
  if(hub){const fn=hub.slice(hub.indexOf('export function strainHtml'),hub.indexOf('export async function stepStrain'));
    assert.deepEqual(kitSequence(fn.replace(/\$\{tone \? ` ag-meter--\$\{tone\}` : ''\}/,'')),kitSequence(row),'same kit parts in the same order as the Hub');
    for(const part of ['label','meter','bar','fill','text','band','chance'])assert.ok(fn.includes(`agch-strain__${part}`)&&row.includes(`agc-strain__${part}`),part);}
});
test('header, tabs, toolbar, empty states and tooltips follow the UI standard',()=>{
  assert.match(hbs,/<h1><span class="ag-header__brand">Ashen Gate<\/span> \| Cinders<\/h1>/);
  assert.match(hbs,/<span class="ag-version">v\{\{version\}\}<\/span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-act="help">/);
  assert.match(hbs,/class="ag-tabs ag-tabs--scroll agc-tabs" role="tablist"/);
  assert.equal((hbs.match(/role="tab"/g)??[]).length,3);assert.equal((hbs.match(/aria-selected=/g)??[]).length,3);
  assert.equal((hbs.match(/class="ag-tab--gm /g)??[]).length,2,'Manage and GM Setup are marked GM and come last');
  assert.doesNotMatch(hbs,/agc-active|agc-card|agc-table|agc-toolbar|agc-note|title=/);
  const end=hbs.slice(hbs.indexOf('ag-toolbar__end'),hbs.indexOf('</div>',hbs.indexOf('ag-toolbar__end')));
  assert.match(end,/<button type="button" class="ag-btn" data-act="cinder-new"/,'New Cinder is a plain button on the right');
  assert.match(end,/<span class="ag-field__hint agc-hint">Import Cinder definitions through General Manager first\.<\/span>/,'its disabled reason is visible text');
  for(const t of ['No Cinder bound to this character yet.','No powers unlocked yet.','No Cinders yet.'])assert.ok(hbs.includes(`<p class="ag-empty__title">${t}</p>`),t);
  assert.ok(hbs.includes('<p class="ag-empty__text">Unlock them in Skill Trees.</p>'));
  assert.ok(hbs.includes('<p class="ag-empty__text">Create one with New Cinder, then bind it.</p>'));
  assert.match(hbs,/<table class="ag-table agc-manage-table">/);
  for(const m of hbs.matchAll(/<i class="fa-solid[^"]*"([^>]*)>/g))assert.match(m[1],/aria-hidden="true"/,m[0]);
  assert.equal((hbs.match(/ag-btn--primary/g)??[]).length,1,'one gold primary: Save Changes');
  assert.match(hbs,/<footer class="ag-footer">\s*<button type="button" class="ag-btn ag-btn--ghost" data-act="setup-cancel">Cancel<\/button>\s*<span class="ag-footer__status"[^>]*>.*<\/span>\s*<button type="button" class="ag-btn ag-btn--primary" data-act="setup-save">/s);
  assert.doesNotMatch(hbs,/toggle-access/);
});
test('D4: Player Access saves only with GM Setup Save Changes; Cancel and a player change nothing',async()=>{
  game.user=gm;saved.delete('playerAccessEnabled');
  const app=game.modules.get(MOD).api.open();app.tab='setup';
  let ctx=await app._prepareContext({});assert.equal(ctx.setup.accessChecked,true);assert.equal(ctx.setup.dirty,false);
  app._stageAccess(false);
  assert.equal(game.settings.get(MOD,'playerAccessEnabled'),true,'unticking the box writes nothing');
  ctx=await app._prepareContext({});assert.deepEqual([ctx.setup.accessChecked,ctx.setup.dirty],[false,true],'a re-render keeps the unsaved choice');
  await app._act({dataset:{act:'setup-cancel'}});
  assert.equal(game.settings.get(MOD,'playerAccessEnabled'),true,'Cancel writes nothing');
  ctx=await app._prepareContext({});assert.deepEqual([ctx.setup.accessChecked,ctx.setup.dirty],[true,false],'Cancel restores the saved value');
  app._stageAccess(false);await app._act({dataset:{act:'tab',tab:'cinders'}});app.tab='setup';
  assert.equal(game.settings.get(MOD,'playerAccessEnabled'),true,'leaving the tab drops the unsaved choice');
  ctx=await app._prepareContext({});assert.equal(ctx.setup.accessChecked,true);
  app._stageAccess(false);await app._act({dataset:{act:'setup-save'}});
  assert.equal(game.settings.get(MOD,'playerAccessEnabled'),false,'Save Changes writes the same setting key');
  game.user=owner;app._stageAccess(true);await app._act({dataset:{act:'setup-save'}});
  assert.equal(game.settings.get(MOD,'playerAccessEnabled'),false,'a player cannot save GM Setup');
  game.user=gm;app.pendingAccess=null;saved.delete('playerAccessEnabled');app.tab='cinders';
});
test('the window opens at the kit size: Comfortable is 1.2x, Compact unchanged; version comes from module.json',async()=>{
  game.user=gm;
  const reopen=async size=>{
    globalThis.document={documentElement:{dataset:size?{agSize:size}:{}}};
    for(const fn of hooks.get('closeApplicationV2')??[])fn(game.modules.get(MOD).api.open());
    return game.modules.get(MOD).api.open();
  };
  const prevDoc=globalThis.document,prevW=globalThis.innerWidth,prevH=globalThis.innerHeight;
  globalThis.innerWidth=4000;globalThis.innerHeight=4000;
  assert.deepEqual((await reopen('comfortable')).options.position,{width:912,height:816});
  assert.deepEqual((await reopen(null)).options.position,{width:760,height:680});
  game.modules.get(MOD).version='9.9.9-test';
  assert.equal((await (await reopen(null))._prepareContext({})).version,'9.9.9-test');
  delete game.modules.get(MOD).version;globalThis.document=prevDoc;globalThis.innerWidth=prevW;globalThis.innerHeight=prevH;
});
test('0.20.1: every Strain change gives the GM a toast with the old and new value; a repeat of the same operation stays quiet',async()=>{
  game.user=gm;const toasts=[],was=ui.notifications.info;ui.notifications.info=m=>toasts.push(m);
  try{
    const start=strain.get(villain).value;
    const src={source:{module:'ashen-gate-test',kind:'gm'},reason:'[TEST] toast'};
    await strain.add(villain,2,src);
    await strain.remove(villain,1,src);
    await strain.set(villain,start,src);
    await strain.set(villain,start,src); // already there: nothing changes
    await strain.add(villain,1,{...src,opId:'toast-op'});await strain.add(villain,1,{...src,opId:'toast-op'});
    assert.deepEqual(toasts,[
      `Strain ${start} → ${start+2} for ${villain.name}.`,
      `Strain ${start+2} → ${start+1} for ${villain.name}.`,
      `Strain ${start+1} → ${start} for ${villain.name}.`,
      `Strain for ${villain.name} stays at ${start}.`,
      `Strain ${start} → ${start+1} for ${villain.name}.`],toasts.join(' | '));
  }finally{ui.notifications.info=was;}
});
