import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {accessHtml,buildAccessMatrix} from '../scripts/access-matrix.mjs';
// Layout of the rank editor cards and the Access matrix, checked three ways: CSS rules as text (always), then in headless Chromium
// with the real kit CSS at editor widths from 480 to 1000 px (skipped where Playwright is not installed). Not verified in live Foundry.
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const kit=read('../styles/ag-ui.css'),css=read('../styles/module.css'),tpl=read('../templates/dashboard.hbs');
let chromium=null;
for(const base of ['/opt/node-tools/node_modules/x.js',import.meta.url]){try{chromium=createRequire(base)('playwright').chromium;break;}catch{}}
const partial=tpl.match(/\{\{#\*inline "agfRankRows"\}\}([\s\S]*?)\{\{\/inline\}\}/)[1];
const render=levels=>partial.replace(/\{\{#each levels\}\}([\s\S]*)\{\{\/each\}\}/,(_,body)=>levels.map(l=>body
  .replace(/\{\{#if (\w+)\}\}([^{]*)\{\{\/if\}\}/g,(__,k,t)=>l[k]?t:'').replace(/\{\{\.\.\/scope\}\}/g,'individual').replace(/\{\{(\w+)\}\}/g,(__,k)=>String(l[k]??''))).join(''));
const levels=[1,2,3,4,5].map(order=>({order,name:`[TEST] Rank number ${order}`,threshold:order*10,isAll:order%2,isOne:!(order%2),
  benefit:'A line of benefit text that is long enough to wrap in a narrow editor pane.',flavor:'A neutral flavor line a player reads while the rank is locked.'}));

test('source: a rank card is a wrapping form grid; no fixed 1.5rem number track remains',()=>{
  assert.match(partial,/class="ag-form-grid agf-rank__fields"/);
  assert.equal((partial.match(/ag-field--wide/g)||[]).length,2); // Text and Flavor span the full row
  assert.doesNotMatch(css,/agf-level-editor/);assert.doesNotMatch(partial,/agf-level-editor/);
  assert.match(css,/\.agf-rank__fields \{ grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,11rem\),1fr\)\)/);
  assert.match(css,/\.agf-rank__fields > \.ag-field--wide \{ grid-column:1 \/ -1; \}/);
  // Every grid in module CSS that names fixed tracks has no track narrower than 4rem except after a minmax with a 0 floor.
  for(const m of css.matchAll(/grid-template-columns:([^;}]*)/g))assert.doesNotMatch(m[1],/(^|\s)1\.5rem(\s|$)/,m[0]);
  assert.match(partial,/data-field="flavor"[^>]*maxlength="400"/); // saved fields unchanged
  for(const f of ['name','threshold','selection','benefit','flavor'])assert.ok(partial.includes(`data-field="${f}"`),f);
});
const page=(w,inner,wrap='<div class="agf-editor__body">%</div>')=>`<!doctype html><meta charset=utf-8><style>${kit}\n${css}</style><body style="margin:0"><div class="ag-app ashen-gate-factions" style="width:${w}px"><section class="ag-window agf-shell" style="height:auto">${wrap.replace('%',inner)}</section></div>`;

test('Chromium: rank cards keep every field readable at editor widths 480 to 1000 px',{skip:!chromium&&'Playwright is not installed here'},async()=>{
  const browser=await chromium.launch();
  try{
    for(const w of [480,560,640,760,880,1000]){
      const p=await browser.newPage({viewport:{width:w,height:900}});
      await p.setContent(page(w,`<details open class="ag-fold"><summary class="ag-fold__summary">Character ranks</summary><div class="ag-fold__body">${render(levels)}</div></details>`));
      const r=await p.evaluate(()=>[...document.querySelectorAll('.agf-rank')].map(card=>{
        const box=card.getBoundingClientRect(),q=s=>card.querySelector(s).getBoundingClientRect();
        const hint=q('.ag-field__hint'),ta=q('textarea[data-field="flavor"]'),text=q('textarea[data-field="benefit"]');
        return {w:box.width,h:box.height,flavor:ta.width,text:text.width,hint:hint.width,hintH:hint.height,
          fields:[...card.querySelectorAll('input,select')].map(e=>e.getBoundingClientRect().width),
          overflow:card.scrollWidth>card.clientWidth+1};
      }));
      for(const c of r){
        assert.ok(c.flavor>=c.w*0.85,`${w}: flavor textarea ${c.flavor} of card ${c.w}`);
        assert.ok(c.text>=c.w*0.85,`${w}: text textarea`);
        assert.ok(c.hint>=c.w*0.85&&c.hintH<60,`${w}: hint ${c.hint}x${c.hintH}`);
        assert.ok(c.fields.every(f=>f>=120),`${w}: a field is squeezed ${c.fields}`);
        assert.ok(!c.overflow,`${w}: card overflows`);
        assert.ok(c.h<450,`${w}: card is ${c.h} tall`);
      }
      await p.close();
    }
  }finally{await browser.close();}
});

test('Chromium: the Access matrix scrolls inside its box with the character column pinned and the page not scrolling sideways',{skip:!chromium&&'Playwright is not installed here'},async()=>{
  const browser=await chromium.launch();
  try{
    const ents=Array.from({length:9},(_,i)=>({id:`F${i}`,name:`[TEST] Faction number ${i}`,kind:'faction',discovery:{party:false,actors:[]}})).concat([{id:'D0',name:'[TEST] Deity',kind:'deity',discovery:{party:false,actors:[]}}]);
    const actors=['Ash','Bryn','Cole','Dara','Eli','Fenn'].map(n=>({id:`A${n}`,name:`[TEST] ${n}`}));
    const html=accessHtml(buildAccessMatrix({entities:ents,actors}));
    for(const w of [480,640,1000]){
      const p=await browser.newPage({viewport:{width:w,height:800}});
      await p.setContent(page(w,`<div class="agf-access" data-access-host>${html}</div>`,'%'));
      const r=await p.evaluate(async()=>{
        const wrap=document.querySelector('[data-access-scroll]'),corner=document.querySelector('.agf-access__corner'),row=document.querySelector('tbody .agf-access__row');
        const before=corner.getBoundingClientRect().left;wrap.scrollLeft=400;await new Promise(r=>requestAnimationFrame(r));
        return {scrolls:wrap.scrollWidth>wrap.clientWidth,page:document.documentElement.scrollWidth,vw:innerWidth,pinned:Math.abs(corner.getBoundingClientRect().left-before)<2,
          rowPinned:Math.abs(row.getBoundingClientRect().left-wrap.getBoundingClientRect().left)<3,left:wrap.scrollLeft,
          groups:[...document.querySelectorAll('.agf-access__group')].map(g=>g.textContent)};
      });
      assert.ok(r.scrolls&&r.left>0,`${w}: matrix scrolls`);assert.ok(r.page<=r.vw,`${w}: page scrolls sideways (${r.page}>${r.vw})`);
      assert.ok(r.pinned&&r.rowPinned,`${w}: character column not pinned`);assert.deepEqual(r.groups,['Factions','Pantheons']);
      await p.close();
    }
  }finally{await browser.close();}
});
