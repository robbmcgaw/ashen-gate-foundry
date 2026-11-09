// 0.49.3 UI pass: the small-text floor, the Roll Tables empty state, and dialog-opening labels. Reads the source, so it needs no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const src = read('../scripts/main.mjs'), css = read('../styles/utilities.css');

test('<small> hints stay at the kit small size, not 83% of the text around them', () => {
  assert.match(css, /\.ag-utilities small,\.agu-overlay small \{font-size:var\(--ag-text-sm\);\}/);
});
test('Roll Tables: no tables gives an explanation instead of a blank select', () => {
  assert.match(src, /This world has no RollTables yet/);
  assert.match(src, /tables\.length\?`<label class="ag-field">Foundry RollTable<select id="agu-table">/);
});
test('buttons that open a dialog end with an ellipsis; Apply names what it applies', () => {
  assert.doesNotMatch(src, /btn\('gold-award'/, 'Award Gold moved to the Party Fund');
  assert.match(src, /btn\('add-status','Apply condition'/);
  assert.match(src, /Send drawn results automatically/);
});
