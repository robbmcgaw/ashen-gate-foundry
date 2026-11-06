import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildAccessMatrix,stageCell,stageMany,stageEveryone,toggleKeys,rowKeys,columnKeys,rangeKeys,planChanges,removalCount,applyAccessToEntity,validateAccessChanges,accessHtml,replaceKeepingView,cellKey,PARTY_ROW} from '../scripts/access-matrix.mjs';
import {setKnown,setMember,setDeityKnown} from '../scripts/membership.mjs';
const code=readFileSync(new URL('../scripts/module.mjs',import.meta.url),'utf8');
const actors=[{id:'A1',name:'[TEST] Ash'},{id:'A2',name:'[TEST] Bryn'},{id:'A3',name:'[TEST] Cole'}];
const fac=(id,name,discovery={},membership={})=>({id,name,kind:'faction',discovery:{party:false,actors:[],...discovery},membership:{party:false,actors:[],...membership}});
const dei=(id,name,discovery={})=>({id,name,kind:'deity',discovery:{party:false,actors:[],...discovery}});
const entities=()=>[
  fac('F1','[TEST] Gilt Compact',{actors:['A1','A2']},{actors:['A1']}),
  fac('F2','[TEST] Ember Court',{party:true},{}),
  dei('D1','[TEST] Sun Mother',{actors:['A3']})];
const build=(draft={},filters={},selection=[],ents=entities())=>buildAccessMatrix({entities:ents,actors,draft,filters,selection});
const cell=(m,c,r)=>m.cells.get(cellKey(c,r));

test('matrix is built from state: rows are the party then characters, columns grouped Factions then Pantheons',()=>{
  const m=build();
  assert.deepEqual(m.rows.map(r=>r.name),['Whole party',...actors.map(a=>a.name)]);
  assert.deepEqual(m.groups.map(g=>[g.label,g.count]),[['Factions',2],['Pantheons',1]]);
  assert.deepEqual(m.columns.map(c=>c.name),['[TEST] Ember Court','[TEST] Gilt Compact','[TEST] Sun Mother']);
  assert.equal(cell(m,'F1','A1').state,'member');assert.equal(cell(m,'F1','A2').state,'known');assert.equal(cell(m,'F1','A3').state,'hidden');
  assert.equal(cell(m,'F1',PARTY_ROW).state,'hidden');
  assert.equal(cell(m,'F2','A3').state,'known');assert.equal(cell(m,'F2','A3').viaParty,true);assert.equal(cell(m,'F2','A3').locked,false);
  assert.equal(cell(m,'D1','A3').state,'known');assert.equal(cell(m,'D1','A1').state,'hidden');
  assert.equal(m.changes.length,0);
});
test('states are the existing ones only; a deity has no Recruited and a state is text',()=>{
  const m=build();
  assert.deepEqual(cell(m,'F1','A3').allowed,['hidden','known','member']);
  assert.deepEqual(cell(m,'D1','A3').allowed,['hidden','known']);
  const html=accessHtml(m);
  for(const w of ['Hidden','Known','Recruited','Factions','Pantheons','Whole party'])assert.ok(html.includes(w),w);
  assert.ok(!/>Joined|Devoted|Revealed</.test(html));
});
test('summary sentences count characters with access',()=>{
  const m=build();
  const s=Object.fromEntries(m.allColumns.map(c=>[c.id,c.summary]));
  assert.equal(s.F1,'2 of 3 characters have access to [TEST] Gilt Compact (1 recruited)');
  assert.equal(s.F2,'3 of 3 characters have access to [TEST] Ember Court');
  assert.equal(s.D1,'1 of 3 characters have access to [TEST] Sun Mother');
  assert.ok(accessHtml(m).includes('2 of 3 characters have access to [TEST] Gilt Compact'));
});
test('staging a cell changes the draft; setting it back to the saved state is a no-op that clears it',()=>{
  const m=build();
  const a=stageCell({},m,'F1','A3','known');assert.equal(a.changed,true);assert.deepEqual(a.draft,{F1:{A3:'known'}});
  const m2=build(a.draft);assert.equal(cell(m2,'F1','A3').changed,true);assert.equal(cell(m2,'F1','A3').base,'hidden');assert.equal(m2.changes.length,1);
  const b=stageCell(a.draft,m2,'F1','A3','hidden');assert.deepEqual(b.draft,{});
  const same=stageCell({},m,'F1','A1','member');assert.equal(same.changed,false);assert.deepEqual(same.draft,{});
});
test('a character cannot be set below what the whole party gives, and a deity cannot be recruited',()=>{
  const m=build();
  const low=stageCell({},m,'F2','A1','hidden');assert.equal(low.skipped,'invalid');assert.deepEqual(low.draft,{});
  const up=stageCell({},m,'F2','A1','member');assert.equal(up.changed,true);
  const rec=stageCell({},m,'D1','A1','member');assert.equal(rec.skipped,'invalid');
  const full=build({},{},[],[fac('F9','[TEST] Full',{party:true},{party:true})]);
  assert.equal(cell(full,'F9','A1').locked,true);assert.equal(stageCell({},full,'F9','A1','known').skipped,'locked');
});
test('bulk apply to selected cells sets all, skips what cannot take the state, and counts both',()=>{
  const m=build();
  const keys=[cellKey('F1','A2'),cellKey('F1','A3'),cellKey('D1','A1'),cellKey('F2','A1')];
  const r=stageMany({},m,keys,'member');
  assert.equal(r.changed,3);assert.equal(r.skipped,1); // the deity cell
  assert.deepEqual(r.draft,{F1:{A2:'member',A3:'member'},F2:{A1:'member'}});
  const h=stageMany({},m,keys,'hidden');assert.equal(h.skipped,1); // Ember Court A1 is covered by the party
});
test('row and column selection pick only visible, editable cells; shift range is a rectangle',()=>{
  const m=build({},{},[],[...entities(),fac('F9','[TEST] Full',{party:true},{party:true})]);
  assert.ok(!rowKeys(m,'A1').includes(cellKey('F9','A1')));
  assert.equal(columnKeys(m,'F1').length,4);
  const range=rangeKeys(m,cellKey('F1','A1'),cellKey('D1','A2'));
  assert.deepEqual(range.sort(),[cellKey('F1','A1'),cellKey('F1','A2'),cellKey('D1','A1'),cellKey('D1','A2')].sort());
  assert.deepEqual(toggleKeys(['x'],['y'],true).sort(),['x','y']);assert.deepEqual(toggleKeys(['x','y'],['y'],false),['x']);
});
test('Reveal to everyone shows the whole party; Hide from everyone clears the party and every character',()=>{
  const m=build();
  assert.equal(m.allColumns.find(c=>c.id==='F1').everyone,false);
  const rev=stageEveryone({},m,'F1','reveal');assert.deepEqual(rev.draft,{F1:{[PARTY_ROW]:'known'}});
  const after=build(rev.draft);assert.equal(cell(after,'F1','A3').state,'known');assert.equal(cell(after,'F1','A1').state,'member');
  assert.equal(after.allColumns.find(c=>c.id==='F1').everyone,true);
  const hide=stageEveryone({},build(),'F2','hide');
  const hm=build(hide.draft);for(const r of [PARTY_ROW,'A1','A2','A3'])assert.equal(cell(hm,'F2',r).state,'hidden',r);
  assert.deepEqual(planChanges(hm,hide.draft),[{factionId:'F2',party:true,state:'hidden'},{factionId:'F2',actorId:'A1',state:'hidden'},{factionId:'F2',actorId:'A2',state:'hidden'},{factionId:'F2',actorId:'A3',state:'hidden'}].filter(x=>true));
});
test('filters narrow rows, columns and states without touching changes or summaries',()=>{
  const m=build({F1:{A3:'known'}},{character:'A3',kind:'faction'});
  assert.deepEqual(m.rows.map(r=>r.id),['A3']);assert.deepEqual(m.columns.map(c=>c.id),['F2','F1']);
  assert.equal(m.changes.length,1);assert.equal(m.allColumns.length,3);
  const hidden=build({}, {state:'member'});assert.deepEqual(hidden.columns.map(c=>c.id),['F1']);assert.deepEqual(hidden.rows.map(r=>r.id),['A1']);
  const one=build({}, {column:'D1'});assert.deepEqual(one.columns.map(c=>c.id),['D1']);
});
test('save plan, recruit removals and the per-person setters agree',()=>{
  const draft={F1:{A1:'known',A3:'member'},D1:{A1:'known'}};
  const m=build(draft);
  assert.deepEqual(planChanges(m,draft).map(c=>`${c.factionId}:${c.actorId}:${c.state}`).sort(),['D1:A1:known','F1:A1:known','F1:A3:member']);
  assert.equal(removalCount(m),1);
  // Same result as calling the per-person setters directly.
  const e=entities()[0];const viaMatrix=applyAccessToEntity({...e,discovery:structuredClone(e.discovery),membership:structuredClone(e.membership)},[{factionId:'F1',actorId:'A1',state:'known'},{factionId:'F1',actorId:'A3',state:'member'}],{isGM:true});
  const direct={...e,discovery:structuredClone(e.discovery),membership:structuredClone(e.membership)};
  setMember(direct,{actorId:'A1',on:false});setMember(direct,{actorId:'A3',on:true});
  assert.deepEqual(viaMatrix.discovery,direct.discovery);assert.deepEqual(viaMatrix.membership,direct.membership);
  const hidden=applyAccessToEntity({...e,discovery:structuredClone(e.discovery),membership:structuredClone(e.membership)},[{factionId:'F1',actorId:'A1',state:'hidden'}],{isGM:true});
  const d2={...e,discovery:structuredClone(e.discovery),membership:structuredClone(e.membership)};setKnown(d2,{actorId:'A1',on:false});
  assert.deepEqual(hidden.discovery,d2.discovery);assert.deepEqual(hidden.membership,d2.membership);
  const god=applyAccessToEntity({...entities()[2]},[{factionId:'D1',party:true,state:'known'},{factionId:'D1',actorId:'A3',state:'hidden'}],{isGM:true});
  assert.equal(god.discovery.party,true);assert.deepEqual(god.discovery.actors,[]);
  const ref=setDeityKnown({discovery:{party:false,actors:['A3']}},{actorId:'A3',on:true});assert.deepEqual(ref.discovery.actors,['A3']);
});
test('GM only: a non-GM is refused by the data layer, and bad changes are rejected',()=>{
  const e=entities()[0];
  assert.throws(()=>applyAccessToEntity(e,[{factionId:'F1',party:true,state:'known'}],{isGM:false}),/GM authorization required/);
  assert.throws(()=>applyAccessToEntity(e,[{factionId:'F1',party:true,state:'known'}]),/GM authorization required/);
  assert.throws(()=>validateAccessChanges([{factionId:'F1',state:'known'}]),TypeError);
  assert.throws(()=>validateAccessChanges([{factionId:'F1',party:true,actorId:'A1',state:'known'}]),TypeError);
  assert.throws(()=>validateAccessChanges([{factionId:'F1',party:true,state:'joined'}]),TypeError);
  assert.throws(()=>applyAccessToEntity(entities()[2],[{factionId:'D1',party:true,state:'member'}],{isGM:true}),/cannot be recruited/);
  // Module wiring: the batch write asserts GM first and is exposed on the API; saving uses the shared setters, one reproject at the end.
  assert.match(code,/async function applyAccess\(changes\)\{\s*assertGM\(\);/);
  assert.match(code,/setAccess:changes=>applyAccess\(changes\)/);
  assert.match(code,/applyAccessToEntity\(f,rows,\{isGM:game\.user\.isGM===true\}\)/);
  assert.match(code,/static async saveAccess\(\)\{try\{\s*assertGM\(\)/);
  assert.match(code,/setDeityKnown\(f,action==='party'/);
});
test('render: unsaved changes indicator, one primary Save Changes at the right, Cancel at the left, verbs on buttons',()=>{
  const clean=accessHtml(build());
  assert.match(clean,/<button[^>]*data-action="saveAccess"[^>]*disabled>Save Changes/);
  const dirty=accessHtml(build({F1:{A3:'known'}}));
  assert.ok(dirty.includes('Unsaved changes'));assert.ok(dirty.includes('Changed'));assert.ok(dirty.includes('was Hidden'));
  assert.ok(!/saveAccess"[^>]*disabled/.test(dirty));
  assert.ok(dirty.indexOf('data-action="cancelAccess"')<dirty.indexOf('data-action="saveAccess"'));
  assert.equal((dirty.match(/ag-btn--primary/g)||[]).length,1);
  assert.match(dirty,/Set selected to…/);assert.match(dirty,/Reveal to everyone/);assert.match(dirty,/Hide from everyone/);
  assert.ok(!/FACTION-|DEITY-/.test(dirty));
  assert.match(dirty,/colspan="2"[^>]*>Factions/);assert.match(dirty,/colspan="1"[^>]*>Pantheons/);
  assert.match(dirty,/aria-label="Access for \[TEST\] Cole, \[TEST\] Gilt Compact"/);
  const sel=accessHtml(build({},{},[cellKey('F1','A2')]));assert.ok(sel.includes('1 cell selected'));assert.ok(!/data-access-bulk hidden/.test(sel));
  assert.match(accessHtml(build()),/data-access-bulk hidden/);
  assert.match(accessHtml(buildAccessMatrix({entities:[],actors})),/No factions or deities yet/);
});
// ---- scroll and focus are kept when only the matrix is redrawn ----
function fakeHost(){
  const focusLog=[];
  const els=new Map();
  const make=(attrs)=>({dataset:attrs,scrollTop:0,scrollLeft:0,focus(o){focusLog.push([attrs.focus,o]);host.ownerDocument.activeElement=this;}});
  const host={
    ownerDocument:{activeElement:null},_html:'',
    contains(el){return [...els.values()].includes(el);},
    get innerHTML(){return this._html;},
    set innerHTML(h){this._html=h;els.clear();
      if(/data-access-scroll/.test(h))els.set('wrap',make({accessScroll:'',focus:'wrap'}));
      if(/data-agf-scroll="access"/.test(h))els.set('pane',make({agfScroll:'access'}));
      for(const m of h.matchAll(/data-focus="([^"]+)"/g))if(!els.has(m[1]))els.set(m[1],make({focus:m[1]}));
      this.ownerDocument.activeElement=null;},
    querySelectorAll(sel){
      const out=[];
      if(sel.includes('data-access-scroll')){if(els.has('wrap'))out.push(els.get('wrap'));if(els.has('pane'))out.push(els.get('pane'));}
      else if(sel==='[data-focus]')for(const [k,v] of els)if(!['wrap','pane'].includes(k)||v.dataset.focus)out.push(v);
      return out;
    }};
  return {host,els,focusLog};
}
test('redrawing the matrix region keeps scroll (both axes), focus and the draft',()=>{
  const {host,els,focusLog}=fakeHost();
  replaceKeepingView(host,accessHtml(build()));
  els.get('wrap').scrollTop=140;els.get('wrap').scrollLeft=320;els.get('pane').scrollTop=55;
  host.ownerDocument.activeElement=els.get('cell:F1:A3');
  replaceKeepingView(host,accessHtml(build({F1:{A3:'known'}})));
  assert.equal(els.get('wrap').scrollTop,140);assert.equal(els.get('wrap').scrollLeft,320);assert.equal(els.get('pane').scrollTop,55);
  assert.deepEqual(focusLog.at(-1),['cell:F1:A3',{preventScroll:true}]);
  assert.ok(host.innerHTML.includes('Unsaved changes'));
  // The window-wide re-render also puts both scroll axes back.
  assert.match(code,/x\.scrollTop=at\[0\];x\.scrollLeft=at\[1\]/);
  assert.match(code,/#guard\.markClean\(\);\s*if\(this\.#access\.open&&Object\.keys\(this\.#access\.draft\)\.length\)this\.#guard\.markDirty\(\)/);
});
test('the matrix has a tab-order free keyboard path and sits in the Factions tab, not GM Setup',()=>{
  const tpl=readFileSync(new URL('../templates/dashboard.hbs',import.meta.url),'utf8');
  const html=accessHtml(build());
  assert.ok(!/<(div|span|td)[^>]*onclick/.test(html));
  assert.match(html,/<input type="checkbox" data-access-pick="cell"/);assert.match(html,/<select data-access-cell/);
  const setup=tpl.slice(tpl.indexOf('{{#if tabSetup}}\n'));
  assert.ok(!setup.includes('accessHost')&&!setup.includes('data-access-host')&&!setup.includes('toggleAccess'));
  assert.ok(tpl.slice(tpl.indexOf('{{#if tabOrgs}}\n'),tpl.indexOf('{{#if tabRequests}}\n  <main')).includes('data-access-host'));
  assert.equal((tpl.match(/data-agf-view="/g)||[]).length,6); // still six top-level tabs
});
