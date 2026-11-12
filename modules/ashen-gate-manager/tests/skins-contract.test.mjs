// docs/skin-contract.md, enforced for every skin in the registry (Standard, Tiles, Pane, Hairline, Chrome 98, Slab, Broadsheet as they are registered):
// data shape, light and dark modes, contrast in both modes, stylesheet scoping, size sets, forbidden constructs, font sheet, licences, budget, link sync.
// Mocked controller and CSS text only: proves the data and the CSS rules, not how a skin renders in Foundry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync,readdirSync} from 'node:fs';
import {createAppearanceController,skinStylesheet,skinFontsheet,syncSkinStylesheet,SKIN_STYLESHEET_ID,SKIN_FONTS_ID,SKIN_TOKEN_NAMES,SKIN_ROLES,DEFAULT_SKIN_ID,RETIRED_SKIN_IDS} from '../scripts/appearance.js';
import {SKIN_DATA} from '../scripts/skins/index.js';

export const EXPECTED_ORDER=['ag-default','ag-tiles','ag-pane','ag-hairline','ag-chrome-98','ag-slab','ag-broadsheet'];
const mk=(world='',user='',mode='system',system=null)=>createAppearanceController({currentUser:()=>({id:'u',isGM:true}),getSetting:k=>k==='worldSkin'?world:k==='userSkin'?user:k==='colourMode'?mode:'',setSetting:async()=>{},subscribeSettings:()=>()=>{},systemScheme:()=>system});
const read=rel=>readFileSync(new URL(`../${rel}`,import.meta.url),'utf8');
const strip=css=>css.replace(/\/\*[\s\S]*?\*\//g,'');
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
const lum=c=>{const [r,g,b]=c.map(lin);return .2126*r+.7152*g+.0722*b;};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const mix=(a,b,p)=>a.map((v,i)=>v*p+b[i]*(1-p));
const FONT_TREE=new URL('../styles/skins/fonts/',import.meta.url);
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(new URL(`${e.name}/`,dir)):[new URL(e.name,dir)]);

test('registry: the seven skins in picker order, Standard first and the default (0.118.2); retired ids are not skins',()=>{
  assert.equal(DEFAULT_SKIN_ID,'ag-default');
  const ids=mk().listSkins().map(s=>s.id);
  assert.deepEqual(ids,EXPECTED_ORDER.filter(id=>ids.includes(id)),'registered skins keep the picker order');
  for(const id of RETIRED_SKIN_IDS)assert.ok(!ids.includes(id),id);
  assert.deepEqual(RETIRED_SKIN_IDS,['ag-parchment','ag-high-contrast','ag-moss-plum']);
  assert.equal(SKIN_DATA.length,ids.length);
});

for(const data of SKIN_DATA){
  const id=data.id,name=id.replace(/^ag-/,'');
  test(`${id}: data shape`,()=>{
    assert.match(id,/^ag-[a-z0-9-]+$/);assert.match(data.label,/^Ashen Gate — \S/);
    assert.ok(data.description.length>10);assert.ok(data.note.length>5);
    for(const t of [data.description,data.note])assert.doesNotMatch(t,/\b(alpha|beta|preview|new)\b/i);
    assert.ok(['light','dark'].includes(data.defaultMode));
    for(const m of ['light','dark'])for(const r of SKIN_ROLES)assert.match(data.modes[m]?.[r]??'',/^#[0-9a-f]{6}$/i,`${m}.${r}`);
    for(const k of ['radiusScale','controlRound','borderW','shadowStrength','spaceScale','fontScale','headingScale','lineScale','letterSpacing'])assert.equal(typeof data.scales?.[k],'number',k);
    // A base skin (Standard) is the kit's own look: no stylesheet and no fonts; every other skin ships both rules.
    assert.equal(data.stylesheet,data.base?null:`styles/skins/${name}.css`);
    assert.ok(Array.isArray(data.fonts));
    assert.equal(data.fontSheet,data.fonts.length?`styles/skins/${name}-fonts.css`:null);
    for(const f of data.fonts){assert.match(f.family,/^AG /);assert.ok(['body','display','alt','mono'].includes(f.role));assert.match(f.file,/^[\w.-]+\.woff2$/);}
    const s=mk().listSkins().find(x=>x.id===id);assert.equal(s.swatches.light.length,4);assert.equal(s.swatches.dark.length,4);assert.equal(s.structural,!data.base);assert.equal(s.base,Boolean(data.base));
  });
  for(const mode of ['light','dark']){
    test(`${id} ${mode}: tokens and contrast (text 4.5:1, focus and control edge 3:1, accent button, soft fills)`,()=>{
      const v=new Map();mk(id,'',mode).applyTo({style:{setProperty:(k,x)=>v.set(k,x)},dataset:{}});
      for(const n of SKIN_TOKEN_NAMES)assert.match(v.get(n),/^#[0-9a-f]{6}$/i,n);
      const c=k=>rgb(v.get(k));const bad=[];
      for(const bg of ['--ag-surface','--ag-surface-sunken','--ag-surface-raised']){
        for(const fg of ['--ag-text','--ag-muted','--ag-accent','--ag-danger','--ag-ok','--ag-warn'])if(ratio(c(fg),c(bg))<4.5)bad.push(`${fg}/${bg} ${ratio(c(fg),c(bg)).toFixed(2)}`);
        if(ratio(c('--ag-focus'),c(bg))<3)bad.push(`focus/${bg}`);
        if(ratio(mix(c('--ag-text'),c('--ag-border'),.22),c(bg))<3)bad.push(`control edge/${bg} ${ratio(mix(c('--ag-text'),c('--ag-border'),.22),c(bg)).toFixed(2)}`);
        if(ratio(c('--ag-border'),c(bg))<3)bad.push(`border/${bg} ${ratio(c('--ag-border'),c(bg)).toFixed(2)}`);
      }
      if(ratio(c('--ag-accent-contrast'),c('--ag-accent'))<4.5)bad.push('on accent');
      for(const tone of ['accent','ok','warn','danger']){
        const soft=mix(c(`--ag-${tone}`),c('--ag-surface-raised'),.16);
        if(ratio(mix(c(`--ag-${tone}`),c('--ag-text'),.8),soft)<4.5)bad.push(`${tone} ink on soft`);
      }
      assert.deepEqual(bad,[]);
      // the declared mode really is that mode: light surfaces are lighter than the text, dark ones darker
      assert.equal(lum(c('--ag-surface'))>lum(c('--ag-text')),mode==='light');
    });
  }
  test(`${id}: data-ag-scheme and tokens follow Light, Dark and Match system`,()=>{
    const attrs=(mode,system)=>{const d={},v=new Map();mk(id,'',mode,system).applyTo({style:{setProperty:(k,x)=>v.set(k,x)},dataset:d});return {d,v};};
    assert.equal(attrs('light','dark').d.agScheme,'light');assert.equal(attrs('dark','light').d.agScheme,'dark');
    assert.equal(attrs('system','dark').d.agScheme,data.base?data.defaultMode:'dark');assert.equal(attrs('system','light').d.agScheme,data.base?data.defaultMode:'light','0.119.0: the base skin (Standard) keeps its own mode under Match system; the others follow the computer');
    assert.equal(attrs('system',null).d.agScheme,data.defaultMode,'no system answer: the skin default mode');
    assert.equal(attrs('light',null).v.get('--ag-surface'),data.modes.light.surface);assert.equal(attrs('dark',null).v.get('--ag-surface'),data.modes.dark.surface);
    assert.equal(attrs('light',null).d.agSkin,id);
  });
  test(`${id}: stylesheet ships, every selector scoped to its own id, forbidden constructs absent, both size sets, personal scales honoured`,()=>{
    assert.equal(skinStylesheet(id),data.stylesheet);
    if(data.base){
      // Standard: the kit's base CSS is the look and follows every personal scale itself (kit 2.6.0), so no sheet is needed.
      const kit=strip(read('styles/ag-ui.css'));
      for(const n of ['--ag-font-scale','--ag-space-scale','--ag-control-scale','--ag-radius-scale','--ag-border-w','--ag-shadow-strength'])assert.ok(kit.includes(`var(${n})`),`the kit uses ${n}`);
      assert.equal(data.fonts.length,0);assert.equal(data.fontSheet,null);
      return;
    }
    const body=strip(read(data.stylesheet));
    assert.doesNotMatch(body,/@font-face|@import|@keyframes|animation\s*:|url\(|https?:/);
    assert.doesNotMatch(body,/#[0-9a-f]{3,8}\b/i,'no hex literals: colours come from tokens');
    const selectors=[...body.matchAll(/([^{}@]+)\{/g)];assert.ok(selectors.length>25);
    for(const m of selectors.filter(m=>!/^(supports|media)\b/.test(m[1].trim())))for(const sel of m[1].trim().split(/,(?![^(]*\))/))
      assert.ok(/^(:where\()?html\[data-ag-skin="/.test(sel.trim())&&sel.includes(`"${id}"`),sel);
    assert.match(body,/\[data-ag-size="comfortable"\]\s*\{[^}]*--ag-control-h/);
    assert.match(body,/:not\(\[data-ag-size="comfortable"\]\)\s*\{[^}]*--ag-control-h/);
    for(const n of ['--ag-font-body','--ag-font-display','--ag-radius','--ag-shadow','--ag-space-3','--ag-text-md','--ag-row-h'])assert.ok(body.includes(n),n);
    for(const n of ['--ag-font-scale','--ag-space-scale','--ag-control-scale',...(data.scales.radiusScale>0?['--ag-radius-scale']:[])])assert.ok(body.includes(n),n);
    assert.ok(!/prefers-color-scheme/.test(body),'a stylesheet never reads the system scheme');
    for(const m of body.matchAll(/(\d+)ms/g))assert.ok(+m[1]<=320,`${m[0]} motion longer than 320ms`);
    for(const m of body.matchAll(/transition[^;]*;/g))assert.ok(/var\(--(ag|agx)-dur/.test(m[0]),`transition uses the kit durations so Reduce motion works: ${m[0]}`);
  });
  test(`${id}: font sheet matches fonts[], files exist as woff2, licence beside them`,()=>{
    assert.equal(skinFontsheet(id),data.fontSheet);
    if(!data.fonts.length)return;
    const css=strip(read(data.fontSheet));
    assert.equal(css.replace(/@font-face\s*\{[^}]*\}/g,'').trim(),'');
    const urls=[...css.matchAll(/url\("([^"]+)"\)/g)].map(m=>m[1]);
    assert.equal(urls.length,data.fonts.length);
    assert.equal([...css.matchAll(/font-display:\s*swap/g)].length,urls.length);
    assert.deepEqual(urls.map(u=>u.split('/').pop()).sort(),data.fonts.map(f=>f.file).sort());
    assert.deepEqual([...css.matchAll(/font-family:\s*"([^"]+)"/g)].map(m=>m[1]).sort(),data.fonts.map(f=>f.family).sort());
    for(const u of urls){
      assert.match(u,new RegExp(`^fonts/${name}/[\\w.-]+\\.woff2$`));
      const f=new URL(`../styles/skins/${u}`,import.meta.url);assert.ok(existsSync(f),u);assert.equal(readFileSync(f).subarray(0,4).toString(),'wOF2',`${u} is woff2`);
    }
    const dir=new URL(`${name}/`,FONT_TREE);
    const lic=readdirSync(dir).filter(n=>/^OFL.*\.txt$/i.test(n));assert.ok(lic.length>=1,'OFL licence text');
    for(const l of lic)assert.match(readFileSync(new URL(l,dir),'utf8'),/SIL OPEN FONT LICENSE Version 1\.1/i);
    const stat=n=>statSync(new URL(n,dir)).size;
    assert.ok(readdirSync(dir).filter(n=>n.endsWith('.woff2')).reduce((a,n)=>a+stat(n),0)<700*1024,'one skin stays under about 700 KB of fonts');
    // the family is named first in the font stack
    assert.match(strip(read(data.stylesheet)),new RegExp(`--ag-font-(body|display):[^;]*"${data.fonts[0].family}"`));
  });
}

test('every font file in the module belongs to a registered skin and the whole tree stays under 2.5 MB',()=>{
  const files=walk(FONT_TREE).filter(u=>u.pathname.endsWith('.woff2'));
  const owned=new Set(SKIN_DATA.flatMap(d=>d.fonts.map(f=>`${d.id.replace(/^ag-/,'')}/${f.file}`)));
  for(const u of files)assert.ok(owned.has(u.pathname.split('/fonts/')[1]),`${u.pathname} is used by no skin`);
  assert.ok(files.reduce((a,u)=>a+statSync(u).size,0)<2.5*1024*1024);
});
test('font sheet follows the skin sheet: both links added, kept, switched and removed together',()=>{
  const doc=(()=>{const head={children:[],appendChild(e){this.children.push(e);}};
    return {head,getElementById:id=>head.children.find(e=>e.id===id)??null,
      createElement:()=>{const attrs={};return {id:'',rel:'',dataset:{},setAttribute:(k,v)=>{attrs[k]=v;},getAttribute:k=>attrs[k]??null,remove(){head.children.splice(head.children.indexOf(this),1);}};}};})();
  const opts={basePath:'modules/ashen-gate-manager',version:'1.2.3'};
  assert.equal(syncSkinStylesheet(doc,'ag-tiles',opts),'modules/ashen-gate-manager/styles/skins/tiles.css?v=1.2.3');
  assert.equal(doc.head.children.length,2);
  assert.equal(doc.getElementById(SKIN_FONTS_ID).getAttribute('href'),'modules/ashen-gate-manager/styles/skins/tiles-fonts.css?v=1.2.3');
  const sheet=doc.getElementById(SKIN_STYLESHEET_ID);
  syncSkinStylesheet(doc,'ag-tiles',opts);assert.equal(doc.head.children.length,2);assert.equal(doc.getElementById(SKIN_STYLESHEET_ID),sheet);
  syncSkinStylesheet(doc,'ag-hairline',opts);assert.equal(doc.head.children.length,2);assert.match(doc.getElementById(SKIN_FONTS_ID).getAttribute('href'),/hairline-fonts\.css/);
  for(const gone of ['unknown',...RETIRED_SKIN_IDS]){syncSkinStylesheet(doc,'ag-tiles',opts);syncSkinStylesheet(doc,gone,opts);assert.equal(doc.head.children.length,0,`${gone} loads nothing`);}
  assert.equal(syncSkinStylesheet(null,'ag-tiles',opts),null);
});
test('retired and unknown skin ids resolve to Standard without a write, as world default or personal choice',()=>{
  for(const old of RETIRED_SKIN_IDS){
    const w=mk(old).getState();assert.equal(w.effective,'ag-default',old);assert.equal(w.source,'fallback');assert.equal(w.invalidWorld,false,'a retired id is not flagged as an error');
    const u=mk('ag-hairline',old).getState();assert.equal(u.effective,'ag-hairline');assert.equal(u.userOverride,null);assert.equal(u.invalidUser,false);
    const root={style:{setProperty(){}},dataset:{}};mk(old).applyTo(root);assert.equal(root.dataset.agSkin,'ag-default');
    assert.equal(skinStylesheet(old),null);assert.equal(skinFontsheet(old),null);
  }
  assert.equal(mk('ag-gone').getState().invalidWorld,true);assert.equal(mk('').getState().effective,'ag-default');
  // A world or person that chose Standard before 0.117.0 gets it back as a real choice.
  assert.equal(mk('ag-default').getState().source,'world');assert.equal(mk('ag-hairline','ag-default').getState().effective,'ag-default');
});
test('Light / Dark / Match system: a bad stored mode reads as Match system; setMode validates',async()=>{
  assert.equal(mk('','','sepia').getState().mode,'system');
  const saved=[];const c=createAppearanceController({currentUser:()=>({id:'u'}),getSetting:()=>'',setSetting:async(k,v)=>saved.push([k,v]),subscribeSettings:()=>()=>{}});
  assert.deepEqual(c.listModes().map(m=>m.id),['system','light','dark']);assert.equal(c.listModes().find(m=>m.selected).id,'system');
  await assert.rejects(()=>c.setMode('sepia'),TypeError);await c.setMode('light');assert.deepEqual(saved,[['colourMode','light']]);assert.equal(c.listModes().find(m=>m.selected).id,'light');
});
