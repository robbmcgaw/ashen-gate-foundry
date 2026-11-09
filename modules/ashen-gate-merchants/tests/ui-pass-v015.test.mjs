// 0.1.5 UI pass: drop-zone and vote-window styles, the narrow item card layout, and labels. Reads the source, so it needs no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const css = read('../styles/merchants.css'), shops = read('../scripts/shops.mjs');

test('the drop zone has its own base look (dashed box, spaced buttons), not only the drag-over variants', () => {
  assert.match(css, /\.ag-merchants \.agm-dropzone \{[^}]*border:var\(--ag-border-w\) dashed var\(--ag-border-strong\)/);
  assert.match(css, /\.ag-merchants \.agm-dropzone > \.ag-btn \{margin-inline-end:var\(--ag-space-2\);\}/);
});
test('the party-purse vote window keeps its padding and its button row', () => {
  assert.match(css, /\.agm-vote-app \.window-content \{padding:var\(--ag-space-4\);\}/);
  assert.match(css, /\.agm-vote-app \.agm-vote-actions \{display:flex;justify-content:space-between;/);
});
test('item rows carry labels and cell classes for the narrow card layout, which never leaves a sideways-scrolling table', () => {
  for (const c of ['agm-cell-price" data-label="Price each"', 'agm-cell-stock" data-label="Stock"', 'agm-cell-hidden" data-label="Hidden"', 'is-actions agm-cell-remove']) assert.ok(shops.includes(c), c);
  assert.match(css, /@container \(max-width:38rem\) \{[\s\S]*tr\.agm-line-main \{display:grid;/);
  assert.match(css, /td\[data-label\]::before \{content:attr\(data-label\)/);
});
test('buttons that open a dialog or picker end with an ellipsis; Unlink all matches its tooltip', () => {
  assert.match(shops, /button\('shop-pick-art','Choose image…'/);
  assert.match(shops, /button\('shop-link-clear','Unlink all'/);
  assert.match(css, /\.agm-shop-art > \.ag-btn \{flex:none;white-space:nowrap;\}/);
});
