// 0.39.1: in Self scope a non-GM player's own character is always the selected one. Mocked Foundry globals: proves the
// logic, wiring and markup, not the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {isOwnCharacter, orderOwnFirst, overlayActors, hasOwnCharacter, effectiveScope, keepSelection, normalizeScope, OVERLAY_DEFAULT_WIDTH, OVERLAY_DEFAULT_HEIGHT} from '../scripts/overlay-scope.mjs';
import {pickerDoc} from './picker-dom.mjs';

const gm={id:'gm',name:'GM',isGM:true,active:true};
const alice={id:'alice',name:'Alice',isGM:false,active:true};
const bob={id:'bob',name:'Bob',isGM:false,active:true};
const carol={id:'carol',name:'Carol',isGM:false,active:true};
const mk=(id,name,owners,statuses=[],extra={})=>{const a={id,name,type:'character',img:'',statuses:new Set(statuses),effects:[],items:[],toggled:[],getFlag:()=>null,
  testUserPermission:(u,level)=>u.isGM||owners.includes(u.id)||level==='LIMITED',
  toggleStatusEffect:async(s,{active})=>{a.toggled.push([s,active]);if(active)a.statuses.add(s);else a.statuses.delete(s);},...extra};return a;};
const ash=mk('b1','[TEST] Ash',['bob']), moss=mk('d1','[TEST] Moss',['alice']), quill=mk('c1','[TEST] Quill',['carol']), wren=mk('a1','[TEST] Wren',['alice']);
const backup=mk('z1','[TEST] Wren - level 2',['alice'],[],{flags:{'ashen-gate-character-hub':{levelBackup:true}}});
const users=[gm,alice,bob,carol];users.get=id=>users.find(u=>u.id===id);
const actors=[ash,moss,quill,wren,backup];actors.get=id=>actors.find(a=>a.id===id);
const settings=new Map(),handlers={once:new Map(),on:new Map()};
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(o){this.options=o;this.rendered=false;this.element={style:{setProperty(){}}};}async render(){this.rendered=true;return this;}async close(){this.rendered=false;this._onClose?.({});}}}}};
globalThis.game={user:gm,users,actors,modules:new Map([[ID,{id:ID,active:true}]]),tables:[],messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,o)=>settings.set(`${ns}.${key}`,{value:o.default,onChange:o.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}},
 socket:{emit:()=>{},on:()=>{}}};
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[{id:'prone',name:'Prone'},{id:'blinded',name:'Blinded'}]};
globalThis.ui={notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>handlers.on.set(k,fn),off:()=>{},callAll:()=>{}};
await import('../scripts/main.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=game.modules.get(ID).api.conditions;
await game.settings.set(ID,'playerAccessEnabled',true);
const names=html=>[...html.matchAll(/<span class="agu-ov-name">([^<]+)<\/span>/g)].map(m=>m[1].replace('[TEST] ',''));
const open=async(user,scope='party')=>{game.user=user;await game.settings.set(ID,'overlayScope',scope);const o=await api.openOverlay();o.selectedId=null;o.statusPick=null;return o;};
const applyOff=html=>/<button[^>]*data-ov-apply[^>]*>/.exec(html)[0].includes(' disabled');
const ids=l=>l.map(a=>a.id);
import {selfSelection, selfLocked} from '../scripts/overlay-scope.mjs';
const sel=o=>o.selectedId;
const card=(html,id)=>new RegExp(`<button[^>]*data-ov-select data-actor="${id}"[^>]*>`).exec(html)[0];

test('selfSelection: keeps a listed pick; else the User Character; else the first; never a foreign id or null while cards exist', () => {
  assert.equal(selfSelection(null,['d1'],undefined),'d1');
  assert.equal(selfSelection('b1',['d1'],'d1'),'d1','a pick not shown is replaced');
  assert.equal(selfSelection(null,['d1','a1'],'a1'),'a1','User Character preferred');
  assert.equal(selfSelection('d1',['d1','a1'],'a1'),'d1','a listed pick of their own is kept');
  assert.equal(selfSelection(null,['d1','a1'],'zz'),'d1','User Character not listed: first');
  assert.equal(selfSelection('a1',[],'a1'),null);
});
test('selfLocked: Self for a non-GM only', () => {
  assert.equal(selfLocked('self',alice),true);assert.equal(selfLocked('self',gm),false);
  assert.equal(selfLocked('party',alice),false);
});
test('Self, one character: selected on open, card fixed, picker and Apply work', async () => {
  const me={...bob};const o=await open(me,'self');
  const html=await o._renderHTML();assert.equal(sel(o),'b1');
  assert.match(card(html,'b1'),/aria-pressed="true"/);assert.match(card(html,'b1'),/ disabled/);
  assert.ok(!applyOff(html),'Apply is enabled'); assert.match(html,/Changing conditions for \[TEST\] Ash/);
  await o.selectCard('b1');assert.equal(sel(o),'b1','clicking never clears it');
  await game.settings.set(ID,'playerAccessEnabled',true);
  await api.closeOverlay();
});
test('Self, several: the User Character is selected; another own card can be picked and is kept; clicking it again does not clear', async () => {
  const me={...alice,character:wren};const o=await open(me,'self');
  let html=await o._renderHTML();assert.equal(sel(o),'a1');assert.doesNotMatch(card(html,'a1'),/ disabled/);
  await o.selectCard('d1');assert.equal(sel(o),'d1');html=await o._renderHTML();assert.equal(sel(o),'d1');
  await o.selectCard('d1');assert.equal(sel(o),'d1');
  const me2={...alice};game.user=me2;o.selectedId=null;await o._renderHTML();assert.equal(sel(o),'d1','no User Character: the first own card in list order');
  await api.closeOverlay();
});
test('switching Party -> Self with another character selected lands on their own', async () => {
  const me={...alice,character:wren};const o=await open(me,'party');
  await o.selectCard('b1');await o._renderHTML();assert.equal(sel(o),'b1','Party keeps the pick');
  await game.settings.set(ID,'overlayScope','self');await o._renderHTML();assert.equal(sel(o),'a1');
  await game.settings.set(ID,'overlayScope','party');await o._renderHTML();assert.equal(sel(o),'a1','back in Party the pick is kept as is');
  await api.closeOverlay();
});
test('Party: an empty selection stays empty (unchanged)', async () => {
  const me={...alice,character:wren};const o=await open(me,'party');await o._renderHTML();assert.equal(sel(o),null);
  assert.equal(keepSelection(null,['a1'],'party'),null);await api.closeOverlay();
});
test('character list changes: the pick follows when its card disappears, and a newly shared own character is picked up', async () => {
  const me={...bob};const o=await open(me,'self');await o._renderHTML();assert.equal(sel(o),'b1');
  const extra=mk('e1','[TEST] Elm',['bob']);actors.push(extra);
  await o._renderHTML();assert.equal(sel(o),'b1','kept');
  o.selectedId='q1';await o._renderHTML();assert.equal(sel(o),'b1','a stale id is replaced');
  actors.splice(actors.indexOf(ash),1);await o._renderHTML();assert.equal(sel(o),'e1','selected card removed: the next own one');
  actors.splice(actors.indexOf(extra),1);actors.push(ash);
  await api.closeOverlay();
});
test('re-render: selection survives refreshes and a refresh from another user\'s action', async () => {
  const me={...bob};const o=await open(me,'self');await o._renderHTML();
  ash.statuses.add('prone');for(let i=0;i<3;i++)await o._renderHTML();assert.equal(sel(o),'b1');ash.statuses.delete('prone');
  await api.closeOverlay();
});
test('no own character: no switch, falls back to the party, selection is not forced', async () => {
  const me={...carol};actors.splice(actors.indexOf(quill),1);
  const o=await open(me,'self');const html=await o._renderHTML();
  assert.doesNotMatch(html,/agu-ov-scope/);assert.equal(sel(o),null);assert.ok(names(html).length>=1);
  actors.splice(2,0,quill);await api.closeOverlay();
});
test('GM: free selection, nothing forced, click toggles', async () => {
  const o=await open(gm,'self');await o._renderHTML();assert.equal(sel(o),null);
  await o.selectCard('b1');assert.equal(sel(o),'b1');await o.selectCard('b1');assert.equal(sel(o),null);
  await api.closeOverlay();
});
test('Test player (ag-test-players/1) listed in Manager: behaves as a player', async () => {
  game.modules.set('ashen-gate-manager',{id:'ashen-gate-manager',active:true});
  game.settings.settings=new Map([['ashen-gate-manager.testPlayers',{}]]);
  const orig=game.settings.get;game.settings.get=(ns,k)=>ns==='ashen-gate-manager'?['bob']:orig(ns,k);
  const o=await open({...bob},'self');await o._renderHTML();assert.equal(sel(o),'b1');
  game.settings.get=orig;game.modules.delete('ashen-gate-manager');await api.closeOverlay();
});
