import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {APPEARANCE_CONTRACT,DEFAULT_SKIN_ID,createAppearanceController,registerAppearanceSettings} from '../scripts/appearance.js';
import {auditTypedReferences,renderGmReferenceMarkers} from '../scripts/manager-resolver-bridge.mjs';

function world(){
  const world=new Map([['worldSkin','ag-default']]),users=new Map(),listeners=new Set();
  function session(id,isGM=false){
    const u={id,isGM},store=users.get(id)??new Map();users.set(id,store);
    return createAppearanceController({currentUser:()=>u,getSetting:key=>key==='worldSkin'?world.get(key):store.get(key)??'',
      setSetting:async(key,v)=>{if(key==='worldSkin'){if(!isGM)throw Error('denied');world.set(key,v);for(const l of listeners)l();}else store.set(key,v);},
      subscribeSettings:fn=>{listeners.add(fn);return ()=>listeners.delete(fn)}
    });
  }
  return {session,world,users};
}
const fakeRoot=()=>({style:{values:new Map(),setProperty(k,v){this.values.set(k,v);}},dataset:{}});
test('theme contract reports only current-user override and skin state',()=>{
  const w=world(),a=w.session('alice'),b=w.session('bob');
  assert.equal(a.contract,APPEARANCE_CONTRACT);
  assert.equal(a.getState().effective,DEFAULT_SKIN_ID);
  assert.equal(b.getState().userOverride,null);
  assert.equal(a.listSkins().length>=2,true);
  assert.equal(a.listSkins().some(s=>'tokens'in s),false);
});
test('GM world default propagates to inheriting players, not an overriding user',async()=>{
  const w=world(),gm=w.session('gm',true),alice=w.session('alice'),bob=w.session('bob');
  await bob.setUserOverride('ag-hairline');
  await gm.setWorldDefault('ag-pane');
  assert.equal(alice.getState().effective,'ag-pane');
  assert.equal(bob.getState().effective,'ag-hairline');
  assert.equal(gm.getState().effective,'ag-pane');
  await bob.setUserOverride('');
  assert.equal(bob.getState().effective,'ag-pane');
  assert.equal(bob.getState().source,'world');
});
test('normal player cannot change default through public API',async()=>{
  const w=world(),player=w.session('player');
  await assert.rejects(player.setWorldDefault('ag-hairline'),/Only GMs/);
  assert.equal(w.world.get('worldSkin'),'ag-default');
});
test('malformed or unknown skin identifiers never persist',async()=>{
  const w=world(),gm=w.session('gm',true),p=w.session('p');
  await assert.rejects(gm.setWorldDefault('hidden-secret-theme'),/Unknown/);
  await assert.rejects(p.setUserOverride('__proto__'),/Unknown/);
  assert.equal(p.getState().effective,'ag-default');
});
test('theme writes only two authorized setting keys; never gameplay or access state',async()=>{
  const w=world(),gm=w.session('gm',true),p=w.session('p');
  await gm.setWorldDefault('ag-pane');await p.setUserOverride('ag-hairline');
  assert.deepEqual([...w.world.keys()],['worldSkin']);
  assert.deepEqual([...w.users.get('p').keys()],['userSkin']);
});
test('per-user override survives controller reconstruction as persistent user-scope state',async()=>{
  const w=world();await w.session('player').setUserOverride('ag-pane');
  const again=w.session('player');assert.equal(again.getState().userOverride,'ag-pane');
});
test('missing/obsolete skin falls back safely without rewriting stored preferences',()=>{
  const w=world();w.world.set('worldSkin','uninstalled');
  w.users.set('player',new Map([['userSkin','obsolete']]));
  const p=w.session('player'),state=p.getState();
  assert.equal(state.effective,'ag-default');assert.equal(state.invalidWorld,true);assert.equal(state.invalidUser,true);
  assert.equal(w.users.get('player').get('userSkin'),'obsolete');
});
test('applyTo changes only scoped application root CSS properties',async()=>{
  const w=world(),p=w.session('p'),root=fakeRoot();
  await p.setUserOverride('ag-pane');const state=p.applyTo(root);
  assert.equal(root.dataset.agSkin,'ag-pane');assert.equal(state.effective,'ag-pane');
  assert.ok(root.style.values.has('--ag-bg'));
  assert.throws(()=>p.applyTo({}),/application root/);
});
test('live settings change publishes updates; disposed controller unsubscribes',async()=>{
  const w=world(),gm=w.session('gm',true),p=w.session('p');let calls=0;
  p.subscribe(()=>calls++);await gm.setWorldDefault('ag-hairline');assert.ok(calls>=1);
  const count=calls;p.dispose();await gm.setWorldDefault('ag-pane');assert.equal(calls,count);
});
test('registers world default as GM restricted and override as user scoped',()=>{
  const registered=[];registerAppearanceSettings({game:{settings:{register:(n,k,v)=>registered.push({n,k,v})}},namespace:'ashen-gate-manager'});
  assert.equal(registered.length,25,'0.119.0: + the one-time Standard return record; 5 appearance + 2 personal appearance values (0.117.0) + 4 sidebar tab (checklist and the three it replaced) + 2 directory filters + 8 player screen switches (0.107.0: + hideLaunchersWithDock) + dock corner + auto-collapse seconds');
  assert.equal(registered[0].v.scope,'world');assert.equal(registered[0].v.restricted,true);
  assert.equal(registered[1].v.scope,'user');assert.equal(registered[1].v.config,false);
  assert.equal(registered[2].k,'colourMode');assert.equal(registered[2].v.scope,'client');assert.equal(registered[2].v.default,'system');assert.equal(registered[3].k,'uiSize');assert.equal(registered[3].v.scope,'client');
  const own=registered.find(r=>r.k==='appearanceOverrides'),world=registered.find(r=>r.k==='worldAppearanceOverrides');
  assert.equal(own.v.scope,'client');assert.equal(own.v.config,false);assert.equal(world.v.scope,'world');assert.equal(world.v.restricted,true);
});
test('player-safe appearance template cannot reach Import, Library or Player Access controls',()=>{
  const text=readFileSync(new URL('../templates/my-appearance.hbs',import.meta.url),'utf8');
  const source=readFileSync(new URL('../scripts/main.js',import.meta.url),'utf8');
  assert.match(text,/data-ap-done/);assert.doesNotMatch(text,/data-ag-action="apply"|data-ag-tab="import"|data-ag-tab="player-access"/);
  // 0.45.0: every Manager menu is GM-only in Game Settings (players open My Appearance from Utilities).
  assert.doesNotMatch(source,/restricted:false/);assert.match(source,/restricted:true/);
  assert.match(source,/if\(!game\.user\?\.isGM\)throw new Error\('Only GMs can open the General Manager/);
});
test('resolver bridge remains GM-only and refuses missing ambiguous references',()=>{
 const r={contract:'ag-definition-resolver/0.1-prototype',resolve:id=>id==='MAT-ONE'?{status:'conflict'}:{status:'not_found'}};
 const rec=[{id:'REC-ONE',refs:[{relation:'requires',target_id:'MAT-ONE',mode:'required'},{relation:'could_use',target_id:'MAT-MISSING',mode:'optional'}]}];
 assert.deepEqual(auditTypedReferences({records:rec,resolver:r,currentUser:()=>({id:'player',isGM:false})}),{status:'forbidden'});
 const report=auditTypedReferences({records:rec,resolver:r,currentUser:()=>({id:'gm',isGM:true})});
 assert.equal(report.unresolvedRequired[0].status,'conflict');assert.equal(report.unresolvedOptional[0].status,'not_found');
 assert.equal(renderGmReferenceMarkers({text:'[[AGREF:MAT-ONE|One]]',resolver:r,currentUser:()=>({isGM:true})}).unresolved.length,1);
});
test('skin fallback order: valid personal skin, else world default skin, else Standard',()=>{
  const state=(world,user)=>{const w=world_(world,user);return w.session('player').getState();};
  function world_(wd,u){const w=world();if(wd!==undefined)w.world.set('worldSkin',wd);if(u!==undefined)w.users.set('player',new Map([['userSkin',u]]));return w;}
  let s=state('ag-hairline','ag-pane');assert.deepEqual([s.effective,s.source],['ag-pane','user']);
  s=state('ag-hairline','retired-skin');assert.deepEqual([s.effective,s.source,s.invalidUser,s.userOverride],['ag-hairline','world',true,null]);
  s=state('ag-pane','');assert.deepEqual([s.effective,s.source],['ag-pane','world']);
  s=state('gone','retired-skin');assert.deepEqual([s.effective,s.source,s.invalidWorld],['ag-default','fallback',true]);
  s=state('gone','ag-broadsheet');assert.equal(s.effective,'ag-broadsheet');
  s=state('ag-hairline','retired-skin');
  const root={style:{setProperty(){}},dataset:{}};world_('ag-hairline','retired-skin').session('player').applyTo(root);
  assert.deepEqual([root.dataset.agSkin,root.dataset.agScheme],['ag-hairline','dark'],'Match system with no system answer: the skin default mode');
});
