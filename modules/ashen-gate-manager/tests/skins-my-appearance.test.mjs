// My Appearance > Skin (0.117.0): the Light / Dark / Match system control, two-mode swatches, system-change refresh. Markup and wiring text checks; not live Foundry rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppearanceController} from '../scripts/appearance.js';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
test('the Skin tab has a labelled Light or dark radio group wired to setMode, and skin cards preview both modes',()=>{
  const hbs=read('../templates/my-appearance.hbs'),main=read('../scripts/main.js');
  assert.match(hbs,/data-ag-mode-picker="my"/);assert.match(hbs,/role="radiogroup" aria-labelledby="ag-mode-label-my"/);assert.match(hbs,/data-ag-mode-value="\{\{id\}\}"/);
  assert.match(hbs,/\{\{#each swatches\.light\}\}[\s\S]*\{\{#each swatches\.dark\}\}/);assert.match(hbs,/\{\{note\}\}/);
  assert.match(read('../templates/manager.hbs'),/swatches\.dark/);
  assert.match(main,/bindSkinPicker\(root\.querySelector\('\[data-ag-mode-picker="my"\]'\),value=>void this\.#setMode\(value\),\{valueKey:'agModeValue'\}\)/);
  assert.match(main,/appearanceController\.setMode\(value\)/);
  assert.match(main,/matchMedia\?\.\('\(prefers-color-scheme: dark\)'\)\?\.addEventListener\?\.\('change',\(\)=>appearanceController\.refresh\(\)\)/);
});
test('the live controller asks the browser for the system scheme and the setting is client scoped, default Match system',()=>{
  const src=read('../scripts/appearance.js');
  assert.match(src,/systemScheme:\(\)=>globalThis\.matchMedia\?\.\('\(prefers-color-scheme: dark\)'\)/);
  const reg=[];import('../scripts/appearance.js').then(m=>m.registerAppearanceSettings({game:{settings:{register:(n,k,v)=>reg.push({k,v})}},namespace:'x'}));
  return Promise.resolve().then(()=>new Promise(r=>setTimeout(r,20))).then(()=>{const mode=reg.find(r=>r.k==='colourMode');assert.equal(mode.v.scope,'client');assert.equal(mode.v.default,'system');assert.equal(mode.v.config,false);});
});
test('changing the system preference while on Match system changes the mode in use; Light and Dark ignore it',()=>{
  let sys='light';const c=createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'?'ag-slab':'',setSetting:async()=>{},subscribeSettings:()=>()=>{},systemScheme:()=>sys});
  assert.equal(c.getState().scheme,'light');sys='dark';assert.equal(c.getState().scheme,'dark');assert.equal(c.getAppearanceState().mode,'system');
  const f=createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'?'ag-slab':k==='colourMode'?'light':'',setSetting:async()=>{},subscribeSettings:()=>()=>{},systemScheme:()=>'dark'});
  assert.equal(f.getState().scheme,'light');
});
test('no module CSS or code outside the retired skin files references a retired skin id',()=>{
  const files=['../styles/manager.css','../styles/ag-ui.css','../styles/chat.css','../styles/pause.css','../styles/player-dock.css','../scripts/main.js','../scripts/dock-controls.js'];
  for(const f of files)assert.doesNotMatch(read(f),/data-ag-skin="ag-(default|parchment|high-contrast|moss-plum)"/,f);
});
