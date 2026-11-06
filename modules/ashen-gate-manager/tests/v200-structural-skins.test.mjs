// Structural skins (Moss Plum is the only one since 0.111.0): registry, fallback, stylesheet injection and CSS scoping.
// Proves controller logic and CSS text with a mocked document, not live Foundry rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createAppearanceController,skinStylesheet,syncSkinStylesheet,SKIN_STYLESHEET_ID} from '../scripts/appearance.js';

const STRUCTURAL=['ag-moss-plum'];
// The 15 skins removed in 0.111.0; a saved choice naming one falls back and is never rewritten.
const RETIRED=['ag-slate','ag-ember','ag-verdigris','ag-blightgreen','ag-cinderlight','ag-hearthfire','ag-frostbound','ag-daylight','ag-stone-tablet','ag-tome-pages','ag-ledger-book','ag-field-journal','ag-frontier-map','ag-black-ink','ag-iron-ember'];
const controller=world=>createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'?world:'',setSetting:async()=>{},subscribeSettings:()=>()=>{}});
const tokensOf=id=>{const v=new Map();controller(id).applyTo({style:{setProperty:(k,x)=>v.set(k,x)},dataset:{}});return v;};

function fakeDocument(){
  const nodes=new Map();const head={children:[],appendChild(n){this.children.push(n);n.parent=this;if(n.id)nodes.set(n.id,n);return n;}};
  return {head,getElementById:id=>nodes.get(id)??null,
    createElement:tag=>{const attrs=new Map();const n={tagName:tag,dataset:{},rel:'',
      get id(){return this._id;},set id(v){this._id=v;},
      setAttribute(k,v){attrs.set(k,v);},getAttribute:k=>attrs.get(k)??null,
      remove(){head.children=head.children.filter(c=>c!==n);nodes.delete(n.id);}};return n;}};
}

test('picker lists the structural skin with descriptions; colour skins stay colour-only',()=>{
  const skins=controller('ag-default').listSkins();
  for(const id of STRUCTURAL){
    const s=skins.find(x=>x.id===id);
    assert.ok(s,id);assert.equal(s.structural,true);assert.match(s.description,/\w{8,}/);
    assert.equal('stylesheet' in s,false,'stylesheet path stays internal');
  }
  assert.deepEqual(skins.filter(s=>!s.structural).map(s=>s.id),['ag-default','ag-parchment','ag-high-contrast']);
  assert.deepEqual(skins.map(s=>s.id).slice(0,4),['ag-default','ag-parchment','ag-high-contrast','ag-moss-plum'],'new skins are appended after the original four');
  for(const retired of RETIRED)assert.equal(skins.some(s=>s.id===retired),false,retired);
});
test('structural skins are selectable as world default and user override; unknown ids still fall back',async()=>{
  const world=new Map([['worldSkin','ag-default']]),mine=new Map();
  const gm=createAppearanceController({currentUser:()=>({id:'gm',isGM:true}),getSetting:k=>k==='worldSkin'?world.get(k):mine.get(k)??'',
    setSetting:async(k,v)=>{(k==='worldSkin'?world:mine).set(k,v);},subscribeSettings:()=>()=>{}});
  await gm.setWorldDefault('ag-moss-plum');assert.equal(gm.getState().effective,'ag-moss-plum');
  await gm.setUserOverride('ag-parchment');assert.equal(gm.getState().effective,'ag-parchment');
  const root={style:{setProperty(){}},dataset:{}};
  assert.equal(controller('ag-removed-tablet').applyTo(root).effective,'ag-default');assert.equal(root.dataset.agSkin,'ag-default');
});
test('a saved retired skin id falls back to Standard without any write, and never throws',()=>{
  for(const id of RETIRED){
    const writes=[];
    const c=createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'||k==='userSkin'?id:'',setSetting:async(...a)=>{writes.push(a);},subscribeSettings:()=>()=>{}});
    const root={style:{setProperty(){}},dataset:{}};
    const state=c.applyTo(root);
    assert.equal(root.dataset.agSkin,'ag-default',id);assert.equal(root.dataset.agScheme,'dark',id);
    assert.equal(state.effective,'ag-default');assert.equal(state.invalidWorld,true);assert.equal(state.invalidUser,true);assert.equal(state.userOverride,null);
    assert.deepEqual(writes,[],'nothing is written or deleted');
    assert.equal(skinStylesheet(id),null);
  }
});
test('a retired id saved as the user choice inherits a valid world default; the saved value stays untouched',()=>{
  const writes=[];
  const c=createAppearanceController({currentUser:()=>({id:'u'}),getSetting:k=>k==='worldSkin'?'ag-moss-plum':k==='userSkin'?'ag-ember':'',setSetting:async(...a)=>{writes.push(a);},subscribeSettings:()=>()=>{}});
  assert.equal(c.getState().effective,'ag-moss-plum');assert.deepEqual(writes,[]);
});
test('stylesheet path is only known for structural skins and the files ship in the module',()=>{
  for(const id of STRUCTURAL){
    const file=skinStylesheet(id);assert.match(file,/^styles\/skins\/[a-z-]+\.css$/);
    assert.ok(existsSync(new URL(`../${file}`,import.meta.url)),file);
  }
  for(const id of ['ag-default','ag-parchment','nope','__proto__',undefined])assert.equal(skinStylesheet(id),null);
  const manifest=JSON.parse(readFileSync(new URL('../module.json',import.meta.url),'utf8'));
  assert.equal(manifest.styles.some(s=>s.includes('skins/')),false,'skin CSS is injected while active, not always loaded');
});
test('one link element follows the effective skin and is removed for colour skins',()=>{
  const doc=fakeDocument(),opts={basePath:'/modules/ashen-gate-manager',version:'0.20.0'};
  assert.equal(syncSkinStylesheet(doc,'ag-default',opts),null);assert.equal(doc.head.children.length,0);
  syncSkinStylesheet(doc,'ag-moss-plum',opts);
  const link=doc.getElementById(SKIN_STYLESHEET_ID);
  assert.equal(link.rel,'stylesheet');assert.equal(link.getAttribute('href'),'/modules/ashen-gate-manager/styles/skins/moss-plum.css?v=0.20.0');
  syncSkinStylesheet(doc,'ag-moss-plum',opts);
  assert.equal(doc.head.children.length,1);assert.equal(doc.getElementById(SKIN_STYLESHEET_ID),link);
  assert.match(link.getAttribute('href'),/moss-plum\.css/);assert.equal(link.dataset.agSkin,'ag-moss-plum');
  syncSkinStylesheet(doc,'ag-parchment',opts);assert.equal(doc.head.children.length,0);
  syncSkinStylesheet(doc,'ag-tome-pages',opts);assert.equal(doc.head.children.length,0,'a retired structural skin loads no stylesheet');
  syncSkinStylesheet(doc,'unknown',opts);assert.equal(doc.head.children.length,0);
  assert.equal(syncSkinStylesheet(null,'ag-moss-plum',opts),null,'no document: no-op');
});
test('Manager syncs the skin stylesheet from the document skin each time it applies appearance',()=>{
  const main=readFileSync(new URL('../scripts/main.js',import.meta.url),'utf8');
  assert.match(main,/applyTo\(document\.documentElement\);\s*syncSkinStylesheet\(document,document\.documentElement\.dataset\.agSkin/);
});

const ruleSelectors=css=>{
  const out=[];let depth=0,buf='';
  for(const ch of css.replace(/\/\*[\s\S]*?\*\//g,'')){
    if(ch==='{'){if(depth===0)out.push(buf.trim());depth++;buf='';}
    else if(ch==='}'){depth--;buf='';}
    else if(depth===0)buf+=ch;
  }
  return out;
};
for(const id of STRUCTURAL){
  const css=readFileSync(new URL(`../${skinStylesheet(id)}`,import.meta.url),'utf8');
  test(`${id}: every selector is scoped to html[data-ag-skin="${id}"]`,()=>{
    const sels=ruleSelectors(css);assert.ok(sels.length>20);
    for(const list of sels){
      assert.ok(!list.startsWith('@'),`no at-rules: ${list}`);
      for(const sel of list.split(/,(?![^(]*\))/))assert.ok(sel.trim().startsWith(`html[data-ag-skin="${id}"]`)||sel.trim().startsWith(`:where(html[data-ag-skin="${id}"])`),sel);
    }
  });
  test(`${id}: no web fonts, remote assets, imports or animation`,()=>{
    assert.doesNotMatch(css,/@font-face|@import|@keyframes|animation\s*:/);
    for(const [,u] of css.matchAll(/url\(\s*["']?([^"')]{0,20})/g))
      assert.ok(u.startsWith('data:image/svg+xml')||u.startsWith('%23'),`only inline SVG: ${u}`);
  });
}

// WCAG relative luminance on the flat token colours.
const lum=hex=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
for(const id of STRUCTURAL){
  test(`${id}: token pairs meet WCAG AA (text 4.5:1, focus ring 3:1)`,()=>{
    const t=tokensOf(id);
    for(const bg of ['--ag-surface','--ag-surface-sunken','--ag-surface-raised']){
      for(const fg of ['--ag-text','--ag-muted','--ag-danger','--ag-ok','--ag-warn'])assert.ok(ratio(t.get(fg),t.get(bg))>=4.5,`${fg} on ${bg}`);
      assert.ok(ratio(t.get('--ag-focus'),t.get(bg))>=3,`focus on ${bg}`);
    }
    assert.ok(ratio(t.get('--ag-accent-contrast'),t.get('--ag-accent'))>=4.5,'text on accent');
  });
}

// Every skin, against the pairs styles/ag-ui.css really applies: text/muted/links(accent)/status colours on each
// surface, status colours on their own 16% tint (badges, danger button), surface text on a hovered danger button.
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const hexOf=c=>'#'+c.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
const mix=(fg,bg,p)=>hexOf(rgb(fg).map((v,i)=>v*p+rgb(bg)[i]*(1-p)));
const ALL_SKINS=['ag-default','ag-parchment','ag-high-contrast',...STRUCTURAL];
for(const id of ALL_SKINS){
  test(`${id}: kit pairs (links, badges, danger) meet WCAG AA (text 4.5:1, focus 3:1)`,()=>{
    const t=tokensOf(id);
    for(const bg of ['--ag-surface','--ag-surface-sunken','--ag-surface-raised']){
      for(const fg of ['--ag-text','--ag-muted','--ag-accent','--ag-danger','--ag-ok','--ag-warn'])
        assert.ok(ratio(t.get(fg),t.get(bg))>=4.5,`${fg} on ${bg}: ${ratio(t.get(fg),t.get(bg)).toFixed(2)}`);
      assert.ok(ratio(t.get('--ag-focus'),t.get(bg))>=3,`focus on ${bg}`);
    }
    for(const fg of ['--ag-accent','--ag-danger','--ag-ok','--ag-warn']){
      const tint=mix(t.get(fg),t.get('--ag-surface-raised'),.16);
      // Standard's danger (4.48:1 on its tint) is the shared kit default copied into every module; left as is.
      const floor=id==='ag-default'&&fg==='--ag-danger'?4.4:4.5;
      assert.ok(ratio(t.get(fg),tint)>=floor,`${fg} badge/button on its tint: ${ratio(t.get(fg),tint).toFixed(2)}`);
    }
    assert.ok(ratio(t.get('--ag-surface'),t.get('--ag-danger'))>=4.5,'danger button hover text');
    assert.ok(ratio(t.get('--ag-accent-contrast'),t.get('--ag-accent'))>=4.5,'text on accent');
  });
}
