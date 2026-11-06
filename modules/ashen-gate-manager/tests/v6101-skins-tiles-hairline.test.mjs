// Tiles and Hairline skins (docs/skin-contract.md): registry, tokens, contrast, stylesheet scoping, font sheet, stylesheet/font link sync.
// Mocked controller and CSS text only; not live Foundry rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {createAppearanceController,skinStylesheet,skinFontsheet,syncSkinStylesheet,SKIN_STYLESHEET_ID,SKIN_FONTS_ID,SKIN_TOKEN_NAMES} from '../scripts/appearance.js';

const SKINS={
  'ag-tiles':{name:'tiles',scheme:'dark',family:'AG Lexend',files:['lexend-latin-400-normal.woff2','lexend-latin-600-normal.woff2']},
  'ag-hairline':{name:'hairline',scheme:'light',family:'AG Plex Sans',files:['ibm-plex-sans-latin-300-normal.woff2','ibm-plex-sans-latin-400-normal.woff2','ibm-plex-sans-latin-500-normal.woff2']}
};
const ctl=(world,user='')=>createAppearanceController({currentUser:()=>({id:'u',isGM:true}),getSetting:k=>k==='worldSkin'?world:user,setSetting:async()=>{},subscribeSettings:()=>()=>{}});
const tokens=id=>{const v=new Map();ctl(id).applyTo({style:{setProperty:(k,x)=>v.set(k,x)},dataset:{}});return v;};
const read=rel=>readFileSync(new URL(`../${rel}`,import.meta.url),'utf8');
const strip=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
const lum=c=>{const [r,g,b]=c.map(lin);return .2126*r+.7152*g+.0722*b;};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const mix=(a,b,p)=>a.map((v,i)=>v*p+b[i]*(1-p));

for(const [id,spec] of Object.entries(SKINS)){
  test(`${id}: registry entry`,()=>{
    const s=ctl('').listSkins().find(x=>x.id===id);
    assert.ok(s);assert.match(s.label,/^Ashen Gate — [A-Z][a-z]+$/);assert.equal(s.scheme,spec.scheme);assert.equal(s.structural,true);assert.equal(s.fonts,true);
    assert.equal(s.swatch.length,4);assert.doesNotMatch(s.description,/alpha|beta|preview|\bnew\b/i);
    assert.equal(skinStylesheet(id),`styles/skins/${spec.name}.css`);assert.equal(skinFontsheet(id),`styles/skins/${spec.name}-fonts.css`);
    assert.equal(ctl(id).getState().effective,id);
  });
  test(`${id}: tokens valid hex, contrast (text 4.5:1, borders and focus 3:1, accent button, soft fills), scheme matches`,()=>{
    const t=tokens(id),c=k=>rgb(t.get(k));const bad=[];
    for(const n of SKIN_TOKEN_NAMES)assert.match(t.get(n),/^#[0-9a-f]{6}$/i,n);
    for(const bg of ['--ag-surface','--ag-surface-sunken','--ag-surface-raised']){
      for(const fg of ['--ag-text','--ag-muted','--ag-accent','--ag-danger','--ag-ok','--ag-warn'])if(ratio(c(fg),c(bg))<4.5)bad.push(`${fg}/${bg}`);
      if(ratio(c('--ag-focus'),c(bg))<3)bad.push(`focus/${bg}`);
      if(ratio(mix(c('--ag-text'),c('--ag-border'),.22),c(bg))<3)bad.push(`control edge/${bg}`);
      if(ratio(c('--ag-border'),c(bg))<3)bad.push(`border/${bg}`);
    }
    if(ratio(c('--ag-accent-contrast'),c('--ag-accent'))<4.5)bad.push('on accent');
    for(const tone of ['accent','ok','warn','danger']){
      const soft=mix(c(`--ag-${tone}`),c('--ag-surface-raised'),.16);
      if(ratio(mix(c(`--ag-${tone}`),c('--ag-text'),.8),soft)<4.5)bad.push(`${tone} ink on soft`);
    }
    assert.deepEqual(bad,[]);
    const dark=lum(c('--ag-surface'))<lum(c('--ag-text'));assert.equal(dark?'dark':'light',spec.scheme);
  });
  test(`${id}: stylesheet ships, every selector scoped, no fonts/remote assets/animation, both size sets define the control tokens`,()=>{
    const body=strip(read(`styles/skins/${spec.name}.css`));
    assert.doesNotMatch(body,/@font-face|@import|@keyframes|animation\s*:|url\(|https?:|#[0-9a-f]{3,8}\b/i);
    const selectors=[...body.matchAll(/([^{}]+)\{/g)];assert.ok(selectors.length>30);
    for(const m of selectors)for(const sel of m[1].trim().split(/,(?![^(]*\))/))
      assert.ok(/^(:where\()?html\[data-ag-skin="/.test(sel.trim())&&sel.includes(`"${id}"`),sel);
    assert.match(body,/\[data-ag-size="comfortable"\]\s*\{[^}]*--ag-control-h/);
    assert.match(body,/:not\(\[data-ag-size="comfortable"\]\)\s*\{[^}]*--ag-control-h/);
    for(const n of ['--ag-font-body','--ag-font-display','--ag-radius','--ag-shadow','--ag-space-3','--ag-text-md','--ag-row-h'])assert.ok(body.includes(n),n);
    assert.ok(body.includes(`"${spec.family}"`));
    // The personal-appearance sliders keep working: sizes multiply by the scale tokens.
    for(const n of ['--ag-font-scale','--ag-space-scale','--ag-control-scale','--ag-radius-scale'])assert.ok(body.includes(n),n);
  });
  test(`${id}: font sheet is @font-face only, relative woff2 urls that exist, licence shipped, within budget`,()=>{
    const css=strip(read(`styles/skins/${spec.name}-fonts.css`));
    assert.equal(css.replace(/@font-face\s*\{[^}]*\}/g,'').trim(),'');
    const urls=[...css.matchAll(/url\("([^"]+)"\)/g)].map(m=>m[1]);
    assert.equal(urls.length,spec.files.length);
    assert.ok([...css.matchAll(/font-display:\s*swap/g)].length===urls.length);
    for(const m of css.matchAll(/font-family:\s*"([^"]+)"/g))assert.equal(m[1],spec.family);
    let total=0;
    for(const u of urls){
      assert.match(u,new RegExp(`^fonts/${spec.name}/[a-z0-9-]+\\.woff2$`));
      const f=new URL(`../styles/skins/${u}`,import.meta.url);assert.ok(existsSync(f),u);total+=statSync(f).size;
      assert.ok(readFileSync(f).subarray(0,4).toString()==='wOF2',`${u} is woff2`);
    }
    assert.deepEqual(urls.map(u=>u.split('/').pop()).sort(),[...spec.files].sort());
    assert.ok(total<1.2*1024*1024,`font budget (${total} bytes)`);
    const lic=read(`styles/skins/fonts/${spec.name}/OFL.txt`);assert.match(lic,/SIL OPEN FONT LICENSE Version 1\.1/i);
  });
}

test('font sheet follows the skin sheet: both links added, kept, switched and removed together',()=>{
  const mkdoc=()=>{const els=new Map();const head={children:[],appendChild(e){this.children.push(e);els.set(e.id,e);}};
    return {head,els,getElementById:id=>head.children.find(e=>e.id===id)??null,
      createElement:()=>{const attrs={};return {id:'',rel:'',dataset:{},setAttribute:(k,v)=>{attrs[k]=v;},getAttribute:k=>attrs[k]??null,remove(){head.children.splice(head.children.indexOf(this),1);}};}};};
  const doc=mkdoc(),opts={basePath:'modules/ashen-gate-manager',version:'1.2.3'};
  assert.equal(syncSkinStylesheet(doc,'ag-default',opts),null);assert.equal(doc.head.children.length,0);
  assert.equal(syncSkinStylesheet(doc,'ag-tiles',opts),'modules/ashen-gate-manager/styles/skins/tiles.css?v=1.2.3');
  assert.equal(doc.head.children.length,2);
  assert.equal(doc.getElementById(SKIN_FONTS_ID).getAttribute('href'),'modules/ashen-gate-manager/styles/skins/tiles-fonts.css?v=1.2.3');
  const sheet=doc.getElementById(SKIN_STYLESHEET_ID);
  syncSkinStylesheet(doc,'ag-tiles',opts);assert.equal(doc.head.children.length,2);assert.equal(doc.getElementById(SKIN_STYLESHEET_ID),sheet);
  syncSkinStylesheet(doc,'ag-hairline',opts);assert.equal(doc.head.children.length,2);
  assert.match(doc.getElementById(SKIN_FONTS_ID).getAttribute('href'),/hairline-fonts\.css/);
  // A skin with a sheet but no fonts removes the font link and keeps its own sheet.
  syncSkinStylesheet(doc,'ag-moss-plum',opts);assert.equal(doc.head.children.length,1);assert.equal(doc.getElementById(SKIN_FONTS_ID),null);
  syncSkinStylesheet(doc,'ag-parchment',opts);assert.equal(doc.head.children.length,0);
  syncSkinStylesheet(doc,'ag-hairline',opts);syncSkinStylesheet(doc,'unknown',opts);assert.equal(doc.head.children.length,0);
});
test('Moss Plum and the original skins ship no font sheet; an unknown stored skin still falls back to Standard',()=>{
  for(const id of ['ag-default','ag-parchment','ag-high-contrast','ag-moss-plum','ag-gone'])assert.equal(skinFontsheet(id),null,id);
  assert.equal(ctl('ag-gone').getState().effective,'ag-default');
});
