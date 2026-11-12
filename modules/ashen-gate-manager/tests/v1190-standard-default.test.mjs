// 0.119.0: Standard (the original look, dark only) stays dark under Match system; the world default returns to Standard once. Mocked controller only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createAppearanceController,DEFAULT_SKIN_ID,STANDARD_RESTORED_KEY,registerAppearanceSettings} from '../scripts/appearance.js';

const ctl=({world='',user='',mode='system',system=null,gm=true,store={}}={})=>{
  const s={worldSkin:world,userSkin:user,colourMode:mode,...store},saved=[];
  const c=createAppearanceController({currentUser:()=>({id:'u',isGM:gm}),getSetting:k=>s[k]??'',setSetting:async(k,v)=>{s[k]=v;saved.push([k,v]);},subscribeSettings:()=>()=>{},systemScheme:()=>system});
  return {c,s,saved};
};

test('Standard under Match system stays dark, even when the computer is in light mode; Light still gives its light mode', () => {
  assert.equal(DEFAULT_SKIN_ID,'ag-default');
  assert.equal(ctl({system:'light'}).c.getState().scheme,'dark','the default world, light computer: the original dark look');
  assert.equal(ctl({world:'ag-default',system:'dark'}).c.getState().scheme,'dark');
  assert.equal(ctl({world:'ag-default',system:null}).c.getState().scheme,'dark');
  assert.equal(ctl({world:'ag-default',mode:'light',system:'dark'}).c.getState().scheme,'light','an explicit Light still works');
  assert.equal(ctl({world:'ag-slab',system:'light'}).c.getState().scheme,'light','other skins still follow the computer');
});

test('the world default goes back to Standard once; a skin picked afterwards is kept; personal choices are not touched; GM only', async () => {
  const a=ctl({world:'ag-tiles',user:'ag-pane'});
  const r=await a.c.restoreStandardDefault();
  assert.deepEqual([r.changed,r.was],[true,'ag-tiles']);
  assert.equal(a.s.worldSkin,'ag-default');assert.equal(a.s[STANDARD_RESTORED_KEY],true);
  assert.equal(a.s.userSkin,'ag-pane','a person’s own pick stays theirs');
  a.s.worldSkin='ag-slab';
  assert.equal((await a.c.restoreStandardDefault()).reason,'already-done');
  assert.equal(a.s.worldSkin,'ag-slab','runs once: a later choice is kept');
  const b=ctl({world:''});
  assert.equal((await b.c.restoreStandardDefault()).changed,false,'already on Standard: only the record is written');
  assert.deepEqual(b.saved,[[STANDARD_RESTORED_KEY,true]]);
  const p=ctl({world:'ag-tiles',gm:false});
  assert.equal((await p.c.restoreStandardDefault()).reason,'not-gm');assert.equal(p.s.worldSkin,'ag-tiles');
});

test('the run record is a hidden, GM-only world setting', () => {
  const reg=[];registerAppearanceSettings({game:{settings:{register:(n,k,v)=>reg.push({k,v})}},namespace:'x'});
  const r=reg.find(x=>x.k===STANDARD_RESTORED_KEY);
  assert.deepEqual([r.v.scope,r.v.config,r.v.restricted,r.v.default],['world',false,true,false]);
});
