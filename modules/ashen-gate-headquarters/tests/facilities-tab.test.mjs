import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {facilityRow,decorationRow,listFacilitiesTab,facilitiesPanel,plural,CONTENT_ACTIONS,CONTENT_FORMS,QUARTERS_ACTIONS,SETUP_ACTIONS,SETUP_FORMS,DEV_ACTIONS,CHIPS} from '../js/facilities-tab.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const code=readFileSync(new URL('../js/main.mjs',import.meta.url),'utf8');
const manifest=JSON.parse(readFileSync(new URL('../module.json',import.meta.url),'utf8'));
const def=(n,extra={})=>({id:`FAC-TEST-${n}`,name:`[TEST] ${n}`,status:'draft',version:'0.1.0',scope:'generic_rules',placements:['shared'],stages:[{key:'s1'}],...extra});
const rows=[facilityRow(def('Forge')),facilityRow(def('Library',{placements:['personal'],status:'approved'}),{unlocked:true}),facilityRow(def('Hall'),{unlocked:true,owned:2,installed:1})];
test('GM list shows every definition with a status chip',()=>{
 const v=listFacilitiesTab(rows);assert.equal(v.total,3);assert.equal(v.shown,3);
 assert.deepEqual(v.groups.map(g=>g.label),CHIPS);
 assert.deepEqual(rows.map(r=>r.chip),['Locked','Unlocked','Acquired']);
});
test('search, filters, sort and group',()=>{
 assert.equal(listFacilitiesTab(rows,{search:'library'}).shown,1);
 assert.equal(listFacilitiesTab(rows,{status:'Acquired'}).shown,1);
 assert.equal(listFacilitiesTab(rows,{placement:'personal'}).shown,1);
 assert.equal(listFacilitiesTab(rows,{search:'nope'}).groups.length,0);
 assert.deepEqual(listFacilitiesTab(rows,{group:'none',sort:'owned'}).groups[0].rows.map(r=>r.owned),[2,0,0]);
 assert.deepEqual(listFacilitiesTab(rows,{group:'definition'}).groups.map(g=>g.label),['Approved','Draft'],'definition statuses are labels, not tokens');
});
test('unlock / acquire controls follow state; inactive Guildhall disables them',()=>{
 const html=facilitiesPanel({},listFacilitiesTab(rows));
 assert.match(html,/data-action="unlock-facility" data-id="FAC-TEST-Forge"/);
 assert.match(html,/data-action="acquire" data-id="FAC-TEST-Library"/);
 const off=facilitiesPanel({},listFacilitiesTab(rows.map(r=>({...r,active:false}))),{active:false,importHtml:'<span data-test-import></span>'});
 assert.ok(!off.includes('data-action="acquire"')&&!off.includes('data-action="unlock-facility"'));
 assert.ok(off.includes('<span data-test-import></span>'),'the importer is available before activation');
});
test('HQ-02: GM Setup holds settings only; rank and rooms live with their content',()=>{
 const a=code.indexOf(' management(s){'),setup=code.slice(a,code.indexOf(' filterCatalog(',a));
 for(const x of [...CONTENT_ACTIONS,...QUARTERS_ACTIONS])assert.ok(!setup.includes(`data-action="${x}"`),`${x} must not be in GM Setup`);
 for(const x of CONTENT_FORMS)assert.ok(!setup.includes(`data-aghq-form="${x}"`));
 for(const x of SETUP_ACTIONS)assert.ok(setup.includes(`data-action="${x}"`),`${x} missing from GM Setup`);
 assert.ok(!/Guild Rank|Player rooms|data-rank/.test(setup),'no Guild Rank or Player rooms card in GM Setup');
 for(const x of SETUP_FORMS)assert.ok(code.includes('data-aghq-form="${SETUP_FORM}"')&&x==='setup',`${x} missing from GM Setup`);
 for(const x of DEV_ACTIONS)assert.ok(setup.includes(`data-action="${x}"`)&&setup.indexOf(`data-action="${x}"`)>setup.indexOf('ag-devtools'),`${x} must be in GM Setup Developer Tools`);
 // Facilities tab: unlock/acquire and Set rank on the Facilities sub-tab; the Decorations sub-tab has the same row actions.
 const guild={rank:1,used:0,slots:2,orders:2};
 const panel=facilitiesPanel({},listFacilitiesTab(rows),{guild})+facilitiesPanel({},listFacilitiesTab(rows),{guild,sub:'decorations'});
 for(const x of CONTENT_ACTIONS)assert.ok(panel.includes(`data-action="${x}"`),`${x} missing from Facilities`);
 for(const x of [...SETUP_ACTIONS,...DEV_ACTIONS,...QUARTERS_ACTIONS])assert.ok(!panel.includes(`data-action="${x}"`));
 // Personal Quarters: Create missing player rooms is a GM-only toolbar action.
 const q=code.slice(code.indexOf(' quarters(s){'),code.indexOf(' roomTabs(rooms,current){'));
 for(const x of QUARTERS_ACTIONS)assert.match(q,new RegExp(`const addRooms=gm\\?\`<div class="ag-toolbar__end"><button type="button" class="ag-btn ag-btn--sm" data-action="${x}">`));
});
test('Facilities: guild rank row with Set rank…, and no rank row before activation',()=>{
 const html=facilitiesPanel({},listFacilitiesTab(rows),{guild:{rank:3,used:1,slots:4,orders:1}});
 assert.match(html,/<strong>Guild rank 3<\/strong> · 1\/4 shared facilities · 1 order per downtime/);
 assert.match(html,/<select data-rank>.*<option value="3" selected>3<\/option>/);
 assert.match(html,/data-action="set-rank">Set rank…<\/button>/);
 assert.ok(!facilitiesPanel({},listFacilitiesTab(rows),{active:false}).includes('data-rank'));
});
const decRows=[decorationRow({id:'FAC-DECOR-TEST-RUG',name:'[TEST] Rug',status:'draft',version:'0.1.0',description:'A woven rug.',gm_notes:'[TEST] secret',art:'worlds/test/a.webp',width:2,height:2}),
 decorationRow({id:'FAC-DECOR-TEST-LAMP',name:'[TEST] Lamp',status:'approved',version:'1.0.0'},{unlocked:true}),
 decorationRow({id:'FAC-DECOR-TEST-BANNER',name:'[TEST] Banner',status:'approved',version:'1.0.0',width:1,height:2},{unlocked:true,owned:2,placed:1})];
test('HQ-09: Facilities and Decorations are kit sub-tabs; the Facilities list holds only facilities',()=>{
 const fac=facilitiesPanel({},listFacilitiesTab(rows),{decor:decRows});
 assert.match(fac,/<div class="ag-tabs ag-tabs--sub" role="tablist" aria-label="Facilities sections">/);
 assert.match(fac,/role="tab" id="aghq-facilities-tab-facilities" data-tab="facilities" aria-controls="aghq-facilities-panel-facilities" aria-selected="true" tabindex="0">Facilities <span class="ag-tab__count">3<\/span>/);
 assert.match(fac,/data-tab="decorations"[^>]*aria-selected="false" tabindex="-1">Decorations <span class="ag-tab__count">3<\/span>/);
 assert.match(fac,/<section class="aghq-subpanel" id="aghq-facilities-panel-facilities" role="tabpanel" aria-labelledby="aghq-facilities-tab-facilities"/);
 assert.ok(!fac.includes('FAC-DECOR-TEST')&&!fac.includes('data-decoration-row'),'decorations are not in the Facilities list');
 const dec=facilitiesPanel({},listFacilitiesTab(rows),{sub:'decorations',decor:decRows});
 assert.equal((dec.match(/data-decoration-row=/g)??[]).length,3);
 assert.ok(!dec.includes('FAC-TEST-Forge'),'facilities are not in the Decorations list');
 assert.match(dec,/<img class="aghq-decor-thumb" src="worlds\/test\/a\.webp" alt="" draggable="false">/);
 assert.match(dec,/A woven rug\./);assert.match(dec,/2×2 squares/);assert.match(dec,/1×2 squares/);
 assert.ok(!/stage|upkeep|staff/i.test(dec.replace(/aghq-[a-z-]+/g,'')),'no stages, upkeep or staffing on a decoration');
 // same actions as a facility
 assert.match(dec,/data-action="unlock-facility" data-id="FAC-DECOR-TEST-RUG"/);
 assert.match(dec,/data-action="acquire" data-id="FAC-DECOR-TEST-LAMP"/);
 assert.match(dec,/data-action="remove-copy" data-id="FAC-DECOR-TEST-BANNER"/);
 assert.match(dec,/data-action="lock-facility" data-id="FAC-DECOR-TEST-LAMP"/);
 assert.match(dec,/Owned 2<\/span><span class="ag-badge">Placed 1/);
 assert.match(dec,/GM notes/);
 assert.ok(!facilitiesPanel({},listFacilitiesTab(rows),{sub:'decorations',decor:decRows.map(r=>({...r,gmNotes:''}))}).includes('[TEST] secret'));
 assert.match(facilitiesPanel({},listFacilitiesTab(rows),{sub:'decorations',active:false,decor:decRows.map(r=>({...r,active:false}))}),/Nothing can be unlocked or acquired until the Guildhall is activated/);
 assert.match(facilitiesPanel({},listFacilitiesTab(rows),{sub:'nope'}),/aria-selected="true" tabindex="0">Facilities/,'unknown sub-tab falls back');
});
test('HQ-07: the second importer is demoted to a labelled Advanced fold, with Open General Manager when it can open',()=>{
 const html=facilitiesPanel({},listFacilitiesTab(rows),{importHtml:'<span data-test-import></span>',manager:true});
 assert.ok(!/ag-toolbar__end/.test(html.slice(html.indexOf('<div class="ag-toolbar">'),html.indexOf('ag-toolbar__count'))),'no importer in the toolbar');
 assert.match(html,/<details class="ag-fold" data-ag-fold-key="facility-import"><summary class="ag-fold__summary"><span class="ag-fold__title">Advanced: import here, or use General Manager<\/span><\/summary>.*<span data-test-import><\/span>.*data-action="open-manager"/s);
 assert.ok(!facilitiesPanel({},listFacilitiesTab(rows),{manager:false}).includes('open-manager'),'no Manager button when Manager is missing');
 assert.match(code,/importHtml:fileButton\(\{label:'Import facility definitions…',accept:'\.json,application\/json'/);
 assert.match(code,/bindFileButtons\(node,async\(\[file\],wrap\)=>.*this\.updateFile\(file\):this\.importFile\(file\)\)/);
 assert.ok(!code.includes("document.createElement('input')"),'no display:none file input');
});
test('HQ-11/HQ-15: filters have visible labels; plurals are real words',()=>{
 const html=facilitiesPanel({},listFacilitiesTab(rows));
 for(const l of ['Status','Placement','Sort','Group'])assert.match(html,new RegExp(`<label class="ag-field ag-field--inline">${l} <select data-fac-filter=`));
 assert.ok(!/stage\(s\)|Hireling\(s\)/.test(html+code),'no lazy plurals');
 assert.match(html,/· 1 stage<\/span>/);
 assert.equal(plural(1,'facility','facilities'),'1 facility');assert.equal(plural(2,'stage'),'2 stages');assert.equal(plural(0,'order'),'0 orders');
});
test('Facilities tab is GM-only in the shell and the data layer still enforces GM',()=>{
 assert.match(code,/facilities\(s\)\{if\(!game\.user\.isGM\)return '';/);
 assert.match(code,/const GM_TABS=\['hirelings','facilities','manage'\];/);
 assert.match(code,/!game\.user\.isGM && GM_TABS\.includes\(this\.tab\)\)this\.tab='builder'/);
 assert.match(code,/GM_TABS\.includes\(tab\)&&!game\.user\.isGM/);
 assert.match(code,/Headquarters facility import is GM-only/);
 for(const k of ['importFacilities','previewFacilityImport'])assert.match(code,new RegExp(k));
});
test('manifest bumped',()=>{assert.equal(manifest.version,MODULE_VERSION);assert.ok(manifest.download.includes(`ashen-gate-headquarters-v${MODULE_VERSION}`));});
test('Facilities toolbar: search, Sort and Group in the row; Status and Placement behind Filters (n); no toolbar with nothing to filter',()=>{
 const html=facilitiesPanel({},listFacilitiesTab(rows));
 const bar=html.slice(html.indexOf('class="ag-toolbar"'),html.indexOf('data-catalog-count'));
 assert.match(bar,/data-fac-filter="sort"/);assert.match(bar,/data-fac-filter="group"/);
 assert.doesNotMatch(bar,/data-fac-filter="status"|data-fac-filter="placement"/);
 const afterBar=html.slice(html.indexOf('data-catalog-count'));
 assert.match(afterBar,/Filters[\s\S]*data-fac-filter="status"[\s\S]*data-fac-filter="placement"/);
 const active=facilitiesPanel({status:'Acquired',placement:'personal'},listFacilitiesTab(rows,{status:'Acquired',placement:'personal'}));
 assert.match(active,/<details[^>]*open/,'an active filter opens the fold');
 const empty=facilitiesPanel({},listFacilitiesTab([]));
 assert.doesNotMatch(empty,/class="ag-toolbar"|data-fac-filter/);assert.match(empty,/No facility definitions yet/);
});
