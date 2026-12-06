// 0.82.0 clean player screen: scene control groups, collapsed start, player dock. Mocked Foundry: proves
// logic and wiring, not the live V14 sidebar, scene controls or dock placement.
import test from 'node:test';
import {withoutDock} from './helpers-dock.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FakeDocument} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createAppearanceController,registerAppearanceSettings,PLAYER_SCREEN_FLAGS,DOCK_CORNER_KEY} from '../scripts/appearance.js';
import {readGmSetupForm,saveGmSetup} from '../scripts/gm-setup.js';
import {presetPolicy} from '../scripts/sidebar-policy.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
function ctl({isGM=true,values={}}={}){
  const store=new Map(Object.entries(values)),writes=[];
  const c=createAppearanceController({currentUser:()=>({id:'u',isGM}),getSetting:k=>k==='worldSkin'?'ag-tiles':store.get(k),
    setSetting:async(k,v)=>{writes.push([k,v]);store.set(k,v);}});
  return {c,writes,store};
}
const fixed=state=>{const subs=new Set();return {getState:()=>state,subscribe:fn=>{subs.add(fn);return()=>subs.delete(fn);},fire:()=>subs.forEach(f=>f()),subs,set:s=>Object.assign(state,s)};};
const player={user:{isGM:false}},gm={user:{isGM:true}};

test('settings: hidden, restricted world values, off by default, plain wording; corner is a GM choice',()=>{
  const reg=[];registerAppearanceSettings({game:{settings:{register:(n,k,v)=>reg.push({k,v})}},namespace:'m'});
  assert.deepEqual(PLAYER_SCREEN_FLAGS.map(f=>f.state),['hideSceneTools','collapsePlayerSidebar','playerDock','hidePlayersList','dockSceneControls','pullSceneNavigationLeft','hideLaunchersWithDock']);
  for(const f of PLAYER_SCREEN_FLAGS){
    const s=reg.find(r=>r.k===f.key).v;
    assert.deepEqual([s.scope,s.config,s.restricted,s.type,s.default],['world',false,true,Boolean,f.state==='hideLaunchersWithDock']);// 0.107.0: the launcher switch is the one that defaults on
    assert.doesNotMatch(`${s.name} ${s.hint}`,/\b(new|beta|alpha|preview)\b|[A-Z]{3,}-/i);
  }
  assert.deepEqual(PLAYER_SCREEN_FLAGS.map(f=>f.name),["Hide Region Controls and Journal Notes from players' scene controls",'Start players with the sidebar collapsed','Show the player dock','Hide the players list from players',"Move players' scene controls under the player dock",'Pull the scene navigation to the left','Hide the Actors sidebar launchers while the dock is showing']);
  const c=reg.find(r=>r.k===DOCK_CORNER_KEY).v;
  assert.deepEqual([c.scope,c.restricted,c.default],['world',true,'top-left']);assert.deepEqual(Object.keys(c.choices),['top-left','top-right','bottom-left','bottom-right']);
});

test('controller: defaults off, GM sets each, players are refused in the data layer, corner validated',async()=>{
  const g=ctl();const st=g.c.getState();
  assert.deepEqual([st.hideSceneTools,st.collapsePlayerSidebar,st.playerDock,st.playerDockCorner],[false,false,false,'top-left']);
  for(const f of PLAYER_SCREEN_FLAGS){await g.c[f.setter](true);assert.equal(g.c.getState()[f.state],true);}
  await g.c.setPlayerDockCorner('bottom-left');assert.equal(g.c.getState().playerDockCorner,'bottom-left');
  await assert.rejects(()=>g.c.setPlayerDockCorner('middle'),/Unknown/);
  const p=ctl({isGM:false});
  for(const f of PLAYER_SCREEN_FLAGS)await assert.rejects(()=>p.c[f.setter](true),/Only GMs/);
  await assert.rejects(()=>p.c.setPlayerDockCorner('top-right'),/Only GMs/);assert.deepEqual(p.writes,[]);
  const seen=[];p.c.subscribe(s=>seen.push(s.hideSceneTools));p.c.noteChange('hidePlayerSceneTools',true);assert.deepEqual(seen,[true]);
  p.c.noteChange(DOCK_CORNER_KEY,'top-right');assert.equal(p.c.getState().playerDockCorner,'top-right');
  assert.equal(ctl({values:{[DOCK_CORNER_KEY]:'bogus'}}).c.getState().playerDockCorner,'top-left');
});

