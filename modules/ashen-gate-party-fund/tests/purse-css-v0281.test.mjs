// 0.28.1: the purse is one card; its form follows the card's own width (container queries, not the viewport: the Hub and the window are resizable panes).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../styles/party-fund.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
function containerBlock(cond){const at=css.indexOf(`@container ${cond} {`);assert.ok(at>=0,`@container ${cond} present`);let d=0,i=css.indexOf('{',at);const start=i+1;for(;i<css.length;i++){if(css[i]==='{')d++;else if(css[i]==='}'&&--d===0)break;}return css.slice(start,i);}
test('CSS: the embed and the purse are size containers; no viewport media queries for the layout',()=>{
 assert.match(css,/\.agpf-embed \{[^}]*container-type:inline-size;/);
 assert.match(css,/\.ag-party-fund \.agpf-purse \{display:flex;flex-wrap:wrap;[^}]*container:agpf-purse\/inline-size;/);
 assert.doesNotMatch(css,/@media[^{]*width/);
 // Title line: the title never wraps and grows; the GM tools follow it (dropping under it, left-aligned, only when they can't fit).
 assert.match(css,/\.agpf-purse > \.agpf-purse__title \{order:1;flex:1 0 auto;white-space:nowrap;\}/);
 assert.match(css,/\.agpf-purse > \.agpf-purse-tools \{order:2;flex:0 1 auto;[^}]*justify-content:flex-start;/);
 assert.match(css,/\.agpf-purse > \.agpf-coins \{order:3;justify-content:center;\}/);
 assert.match(css,/\.agpf-purse > \.agpf-purse-move \{order:5;\}/);
 assert.match(css,/\.agpf-purse > \.agpf-purse-caption \{order:6;text-align:center;/);
 // Medium (the default): Character on its own line, then Coin, Amount and the two buttons, centred.
 assert.match(css,/\.agpf-purse-move \{display:grid;grid-template-columns:repeat\(3,max-content\);justify-content:center;align-items:end;/);
 assert.match(css,/\.agpf-purse-move > \.agpf-purse-who \{grid-column:1 \/ -1;\}/);
 assert.match(css,/\.agpf-purse-move \.agpf-purse-buttons \{display:grid;grid-template-columns:1fr 1fr;/,'Deposit and Take always equal width');
 assert.match(css,/\.agpf-purse-move :is\(select,input,\.ag-btn\) \{box-sizing:border-box;height:var\(--ag-control-h\) !important;min-height:var\(--ag-control-h\);/,'one control height');
 assert.match(css,/#agpf-purse-amount \{width:calc\(9ch \+ 2 \* var\(--ag-space-3\)\);\}/,'room for 6 digits');
});

test('CSS: wide and narrow purse forms and the toolbar layouts are container queries',()=>{
 const wide=containerBlock('agpf-purse (min-width:33rem)');
 assert.match(wide,/\.agpf-purse-move \{grid-template-columns:minmax\(8.5rem,16rem\) repeat\(3,max-content\);\}/,'one line');
 assert.match(wide,/\.agpf-purse-who \{grid-column:auto;\}/);
 const narrow=containerBlock('agpf-purse (max-width:24.99rem)');
 assert.match(narrow,/\.agpf-purse-move \{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);justify-content:stretch;\}/,'Coin and Amount side by side');
 assert.match(narrow,/\.agpf-purse-buttons \{grid-column:1 \/ -1;\}/,'Deposit and Take share the last line');
});
