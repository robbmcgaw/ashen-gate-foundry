import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rankUnlocksFold,unlockGroups,refreshUnlockCount,setGroupChecked,rankRulesPayload,setupChanges} from '../js/setup-form.mjs';
import {facilityRow,listFacilitiesTab,facilitiesPanel,groupRows,GROUPS,SUB_TABS} from '../js/facilities-tab.mjs';
const code=readFileSync(new URL('../js/main.mjs',import.meta.url),'utf8');
const css=readFileSync(new URL('../styles/headquarters.css',import.meta.url),'utf8');
const mk=(n,category,extra={})=>({id:`FAC-TEST-${n}`,name:`[TEST] ${n}`,category,status:'draft',version:'0.1.0',placements:['shared'],stages:[{key:'s1'}],...extra});
const catalog=[mk('Rug','Decoration'),mk('Forge','Profession'),mk('Lamp','Decoration'),mk('Desk','Personal'),mk('Anvil','Profession'),mk('Plain','')];
const rule=(rank,refs=[])=>({rank,shared_facility_slots:2,orders_per_downtime:2,unlock_refs:refs});

test('unlock choices are grouped by category: workbenches, decorations, then other categories, uncategorized last',()=>{
  const g=unlockGroups(catalog,rule(1));
  assert.deepEqual(g.map(x=>x.title),['Profession workbenches','Decorations','Personal','Other facilities']);
  assert.deepEqual(g[0].items.map(i=>i.name),['[TEST] Forge','[TEST] Anvil'],'catalog order kept inside a group');
});
test('unknown ticked ids stay visible and ticked in a Not in the catalog group',()=>{
  const g=unlockGroups(catalog,rule(2,['FAC-GONE']));
  assert.equal(g.at(-1).title,'Not in the catalog');assert.equal(g.at(-1).items[0].checked,true);
  assert.match(rankUnlocksFold(rule(2,['FAC-GONE']),catalog),/name="unlock_2" value="FAC-GONE" checked/);
});
test('one labelled fold per rank, with the ticked count; names stay unlock_N; the label wraps the checkbox',()=>{
  const html=rankUnlocksFold(rule(3,['FAC-TEST-Rug','FAC-TEST-Forge']),catalog);
  assert.match(html,/^<details class="ag-fold" data-ag-fold-key="rank-unlocks-3"><summary class="ag-fold__summary"><span class="ag-fold__title">Facilities unlocked at rank 3<\/span><span class="ag-fold__count">2<\/span>/);
  assert.equal((html.match(/<input type="checkbox" name="unlock_3"/g)||[]).length,catalog.length);
  assert.ok(!/name="unlock_[^3]"/.test(html));
  assert.match(html,/<label class="aghq-check"><input type="checkbox" name="unlock_3" value="FAC-TEST-Rug" checked><span>\[TEST\] Rug<\/span><\/label>/);
  assert.match(html,/<label class="aghq-check"><input type="checkbox" name="unlock_3" value="FAC-TEST-Desk" ><span>/);
  assert.match(html,/<h4 class="ag-eyebrow">Decorations \(2\)<\/h4>/);
  assert.equal((html.match(/data-action="unlock-group"/g)||[]).length,2*4,'select all / none per group');
  assert.ok(!/<details[^>]*>[\s\S]*<details/.test(html),'no fold inside a fold');
});
test('an empty catalog shows an empty state, not an empty grid',()=>{
  assert.match(rankUnlocksFold(rule(1),[]),/No facilities imported yet/);
});
test('saved data shape is unchanged: the same refs come back whatever the grouping order',()=>{
  const data={getAll:k=>k==='unlock_1'?['FAC-TEST-Rug','FAC-TEST-Forge']:[],get:()=>null};
  assert.deepEqual(rankRulesPayload(data)[0].unlock_refs,['FAC-TEST-Rug','FAC-TEST-Forge']);
  const state={config:{name:'G',bounds:{width:24,height:18},background:'',background_fit:'contain',background_x:50,background_y:50,background_opacity:100,
    rank_rules:[1,2,3,4,5].map(r=>rule(r,r===1?['FAC-TEST-Forge','FAC-TEST-Rug']:[]))}};
  const form={name:'G',width:'24',height:'18',background:'',background_fit:'contain',background_x:'50',background_y:'50',background_opacity:'100',player_access_enabled:'on'};
  for(let r=1;r<=5;r++){form[`slots_${r}`]='2';form[`orders_${r}`]='2';}
  const get=k=>form[k]??null;
  assert.deepEqual(setupChanges(state,true,{get,getAll:k=>k==='unlock_1'?['FAC-TEST-Rug','FAC-TEST-Forge']:[]}),{},'DOM order alone is not a change');
  assert.deepEqual(Object.keys(setupChanges(state,true,{get,getAll:k=>k==='unlock_1'?['FAC-TEST-Rug']:[]})),['rules']);
});
// Minimal DOM stand-ins for the count and group buttons.
const fakeFold=(names)=>{const boxes=names.map(([name,checked])=>({type:'checkbox',name,checked}));
  const count={textContent:'?'};const group={querySelectorAll:()=>boxes};
  const details={querySelector:s=>s==='.ag-fold__count'?count:null,querySelectorAll:()=>boxes.filter(b=>b.checked)};
  boxes.forEach(b=>{b.closest=s=>s==='details.ag-fold'?details:null;});const button={closest:s=>s==='[data-unlock-group]'?group:null};
  return {boxes,count,button};};
test('the fold count follows the ticked boxes; Select all / none change the group and report whether anything changed',()=>{
  const f=fakeFold([['unlock_1',true],['unlock_1',false],['unlock_1',false]]);
  refreshUnlockCount(f.boxes[0]);assert.equal(f.count.textContent,'1');
  assert.equal(setGroupChecked(f.button,true),true);assert.equal(f.count.textContent,'3');
  assert.equal(setGroupChecked(f.button,true),false);
  assert.equal(setGroupChecked(f.button,false),true);assert.equal(f.count.textContent,'0');
  const other=fakeFold([['name',true]]);refreshUnlockCount(other.boxes[0]);assert.equal(other.count.textContent,'?','other inputs never touch a count');
});
test('GM Setup: the rank table keeps three columns and no per-row checkbox list; folds sit below it; styles come from headquarters.css',()=>{
  const a=code.indexOf(' management(s){'),setup=code.slice(a,code.indexOf(' filterCatalog(',a));
  assert.ok(!setup.includes('<th scope="col">Auto-unlocked'),'unlock column removed from the table');
  assert.ok(setup.includes('rankUnlocksFold(r,[...s.catalog,...(s.decor_catalog??[])'),'decoration objects are offered beside the facilities, as Decoration');
  assert.ok(setup.indexOf('</table>')<setup.indexOf('${rankFolds}'));
  assert.match(css,/\.aghq-unlock-grid\s*\{[^}]*grid-template-columns/);
  assert.match(css,/\.aghq-check\s*\{[^}]*min-height:var\(--ag-control-h-sm\)/);
  assert.match(css,/\.aghq-check > input\[type="checkbox"\]\s*\{[^}]*accent-color:var\(--ag-accent\)/);
});

// Facilities tab: category.
const rows=[facilityRow(mk('Forge','Profession')),facilityRow(mk('Rug','Decoration'),{unlocked:true}),facilityRow(mk('Lamp','Decoration')),facilityRow(mk('Plain',''))];
test('rows carry their category; search matches category text',()=>{
  assert.deepEqual(rows.map(r=>r.category),['Profession','Decoration','Decoration','']);
  assert.equal(listFacilitiesTab(rows,{search:'decoration'}).shown,2);
});
test('Category filter and Category grouping (Profession, Decoration, others, Uncategorized)',()=>{
  assert.equal(listFacilitiesTab(rows,{category:'Decoration'}).shown,2);
  assert.equal(listFacilitiesTab(rows,{category:'all'}).shown,4);
  assert.deepEqual(listFacilitiesTab(rows).categories,['Profession','Decoration']);
  assert.deepEqual(groupRows(rows,'category').map(g=>`${g.label}:${g.rows.length}`),['Profession:1','Decoration:2','Uncategorized:1']);
  assert.ok(GROUPS.some(([k,l])=>k==='category'&&l==='Category'));
});
test('Facilities list shows a category badge per row, a Category group option and a Category filter in the Filters fold',()=>{
  const html=facilitiesPanel({},listFacilitiesTab(rows));
  assert.match(html,/<span class="ag-badge aghq-category" data-category="Decoration">Decoration<\/span>/);
  assert.equal((html.match(/aghq-category/g)||[]).length,3,'no badge for an uncategorized facility');
  assert.match(html,/<option value="category" >Category<\/option>/);
  const filters=html.slice(html.indexOf('data-ag-fold-key="facility-filters"'),html.indexOf('data-ag-fold-key="facility-import"'));
  assert.match(filters,/data-fac-filter="category"><option value="all" selected>Any<\/option><option value="Profession" >Profession<\/option><option value="Decoration" >Decoration<\/option>/);
  assert.match(filters,/ag-fold__count">0</);
  const on=facilitiesPanel({category:'Decoration'},listFacilitiesTab(rows,{category:'Decoration'}));
  assert.match(on,/ag-fold__count">1</);assert.match(on,/<details class="ag-fold" data-ag-fold-key="facility-filters" open>/);
  assert.ok(!on.includes('[TEST] Forge'));
  const grouped=facilitiesPanel({group:'category'},listFacilitiesTab(rows,{group:'category'}));
  assert.match(grouped,/<h4 class="ag-eyebrow">Decoration \(2\)<\/h4>/);
});
test('the second sub-tab is Decorations; no Room art wording anywhere; Help uses the same name',()=>{
  assert.deepEqual(SUB_TABS,[['facilities','Facilities'],['decorations','Decorations']]);
  const dec=facilitiesPanel({},listFacilitiesTab(rows),{sub:'decorations',decor:[]});
  assert.match(dec,/Decorations <span class="ag-tab__count">0<\/span>/);
  assert.match(dec,/No decorations yet/);
  assert.match(code,/The Decorations sub-tab lists decoration objects/);
  for(const f of ['main.mjs','facilities-tab.mjs','logic.mjs'])assert.ok(!/room art/i.test(readFileSync(new URL(`../js/${f}`,import.meta.url),'utf8')),`${f} says room art`);
  assert.ok(!/room art/i.test(readFileSync(new URL('../README.md',import.meta.url),'utf8')));
});
