// Pane skin look-specific checks (docs/skin-contract.md section 6): contrast on the tint over the worst scene, blur and Low effects, motion, shadows.
// The generic skin rules (data shape, both modes, scoping, fonts) are in skins-contract.test.mjs. Mocked controller and CSS text only; not live Foundry rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createAppearanceController} from '../scripts/appearance.js';

const read=rel=>readFileSync(new URL(`../${rel}`,import.meta.url),'utf8');
const strip=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');
const tokens=(id,mode)=>{const v=new Map();createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'?id:k==='colourMode'?mode:'',setSetting:async()=>{},subscribeSettings:()=>()=>{}}).applyTo({style:{setProperty:(k,x)=>v.set(k,x)},dataset:{}});return v;};
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
const lum=c=>{const [r,g,b]=c.map(lin);return .2126*r+.7152*g+.0722*b;};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const mix=(a,b,p)=>a.map((v,i)=>v*p+b[i]*(1-p));
const CSS=read('styles/skins/pane.css');
const BODY=strip(CSS);
const alphaOf=(mode,name)=>{const m=BODY.match(new RegExp(`html\\[data-ag-skin="ag-pane"\\]\\[data-ag-scheme="${mode}"\\]\\s*\\{[^}]*${name}:\\s*(\\d+)%`));assert.ok(m,`${mode} ${name}`);return Number(m[1])/100;};
const SCENES=[0,255].flatMap(r=>[0,255].flatMap(g=>[0,255].map(b=>[r,g,b])));

for(const mode of ['light','dark']){
test(`ag-pane ${mode}: contrast holds on the tint blended over every scene (frame, card, field), the figure the skin promises`,()=>{
    const t=tokens('ag-pane',mode),c=k=>rgb(t.get(k));
    const a=alphaOf(mode,'--agx-tint'),ac=alphaOf(mode,'--agx-tint-card');
    assert.ok(a>=.8&&a<=1,'frame tint opacity');assert.ok(ac>=.55&&ac<=1,'card tint opacity');
    const bad=[];
    for(const scene of SCENES){
      const frame=mix(c('--ag-surface'),scene,a);                    // window frame over the scene
      const card=mix(c('--ag-surface-raised'),frame,ac);              // cards, rows, tables, folds over the frame
      const field=mix(c('--ag-surface-sunken'),frame,ac);             // inputs over the frame
      const tab=mix(rgb(t.get('--ag-text')),frame,.09);               // tab and segmented track: 9% text over the frame
      const surfaces={frame,card,field,tab};
      for(const [name,bg] of Object.entries(surfaces)){
        // The tab and segmented track only ever carries labels (text, muted) and the focus ring; coloured text sits on the frame, cards and fields.
        for(const fg of (name==='tab'?['--ag-text','--ag-muted']:['--ag-text','--ag-muted','--ag-accent','--ag-danger','--ag-ok','--ag-warn']))if(ratio(c(fg),bg)<4.5)bad.push(`${scene} ${fg} on ${name} ${ratio(c(fg),bg).toFixed(2)}`);
        if(ratio(c('--ag-focus'),bg)<3)bad.push(`${scene} focus on ${name}`);
        if(ratio(mix(c('--ag-text'),c('--ag-border'),.22),bg)<3)bad.push(`${scene} control edge on ${name}`);
      }
    }
    assert.deepEqual(bad,[]);
  });
}
test('Pane: blur only on the window frame, scaled by --ag-effects, behind @supports and off under Low effects',()=>{
  const blurs=[...BODY.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>/backdrop-filter:\s*blur\(/.test(m[2]));
  assert.equal(blurs.length,1);                                  // one rule: the window frame, carrying the prefixed and the standard declaration
  assert.equal((BODY.match(/^\s*(?:-webkit-)?backdrop-filter:/gm)||[]).length,2);
  assert.ok(blurs.every(m=>/\.application\.ag-app\s*$/.test(m[1].trim())));
  assert.match(BODY,/blur\(calc\(var\(--ag-blur, 18px\) \* var\(--ag-effects, 1\)\)\)/);
  assert.match(BODY,/@supports \(backdrop-filter: blur\(1px\)\) or \(-webkit-backdrop-filter: blur\(1px\)\)/);
  assert.match(BODY,/:not\(\[data-ag-effects="low"\]\) \.application\.ag-app/);
  assert.match(BODY,/\[data-ag-effects="low"\]/);
  // the opaque fallback is declared before (outside) the glass rule
  assert.match(BODY,/\.application\.ag-app \{\s*background-color: var\(--ag-surface\);/);
});
test('Pane: 320ms eased motion, zero under reduced motion, shadows scale with strength',()=>{
  assert.match(BODY,/--agx-dur: 320ms/);assert.match(BODY,/\[data-ag-motion="reduce"\]\s*\{\s*--agx-dur: 0ms/);
  assert.match(BODY,/--ag-shadow: [^;]*var\(--ag-shadow-strength\)/);
  assert.doesNotMatch(BODY,/transition:[^;]*\b\d+m?s\b/);        // durations only through --agx-dur
});
