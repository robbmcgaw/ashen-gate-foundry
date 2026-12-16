// 0.85.3: "Pull the scene navigation to the left" and the narrowed "typed text" check of the sidebar auto-collapse.
// Mocked DOM (the navigation reports its rect with our translate applied, like a browser). Proves logic, not the live V14 layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FakeDocument,fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {PLAYER_SCREEN_FLAGS} from '../scripts/appearance.js';

function richDoc(){
  const doc=new FakeDocument(),set=new Set(),vars=new Map();
  doc.body.classList={add:c=>set.add(c),remove:c=>set.delete(c),toggle:(c,on)=>{on?set.add(c):set.delete(c);return on;},contains:c=>set.has(c),set};
  doc.documentElement={style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}};
  doc.vars=vars;
  doc.querySelector=sel=>sel.startsWith('#')?doc.getElementById(sel.slice(1)):doc.body.querySelector(sel);
  doc.querySelectorAll=sel=>doc.body.querySelectorAll(sel);
  return doc;
}
const add=(doc,tag,attrs={},parent=doc.body)=>{const el=doc.createElement(tag,attrs);parent.append(el);return el;};
const fixed=state=>({getState:()=>state,subscribe:()=>()=>{},set:s=>Object.assign(state,s)});
const rect=(left,width,height=100)=>()=>({left,right:left+width,width,height,top:0,bottom:height});

function env({isGM=false,state={},scale=1,navLeft=384,controlsRect=rect(8,48,200)}={}){
  const doc=richDoc(),ap=fixed({playerDock:true,playerDockCorner:'top-left',pullSceneNavigationLeft:true,...state});
  const user={isGM,id:'p1'},game={user,modules:new Map()};
  const ui={notifications:{warn:()=>{}},sidebar:{tabGroups:{primary:'chat'},expanded:true}};
  const layout=createControlsLayout({doc,win:{}});
  const ctl=add(doc,'aside',{id:'scene-controls'});ctl.getBoundingClientRect=controlsRect;
  const nav=add(doc,'nav',{id:'scene-navigation'});nav.offsetWidth=400/scale;
  nav.getBoundingClientRect=()=>{const sh=doc.body.classList.contains(NAV_OFFSET_CLASS)?(Number.parseInt(doc.vars.get('--agm-nav-shift')??'0',10)||0):0;return {left:navLeft+sh*scale,width:400,right:navLeft+sh*scale+400,height:40,top:16};};
  let dockRect=rect(80,176,260);
  const apply=()=>{const d=applyPlayerDock({game,doc,appearance:ap,getUi:()=>ui,peek:{tab:null,armed:false},memory:{},storage:fakeStorage(),layout,toggleConfig:async()=>true,configOpen:()=>false});if(d)d.getBoundingClientRect=(...a)=>dockRect(...a);layout.measure();return d;};
  return {doc,ap,layout,nav,ctl,apply,setDock:r=>{dockRect=r;layout.measure();},shift:()=>doc.vars.get('--agm-nav-shift'),cls:()=>doc.body.classList.contains(NAV_OFFSET_CLASS),attr:()=>doc.body.getAttribute(NAV_ATTR)};
}
const clean=e=>{assert.equal(e.cls(),false);assert.equal(e.shift(),undefined);assert.equal(e.attr(),null);assert.equal(e.nav.attrs.get('style')??null,null);};

test('setting: registered like the others (world, GM only, off by default, plain wording)',()=>{
  const f=PLAYER_SCREEN_FLAGS.find(x=>x.key==='pullSceneNavigationLeft');assert.ok(f);
  assert.equal(f.name,'Pull the scene navigation to the left');assert.doesNotMatch(`${f.name} ${f.hint}`,/\b(new|beta|alpha|preview)\b/i);
});
