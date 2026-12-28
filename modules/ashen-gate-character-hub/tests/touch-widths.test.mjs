import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
const line = start => css.split('\n').find(l => l.startsWith(start)) ?? '';

test('touch: the Inventory action column is sized from --agch-sq (narrow on touch), not from the 44px control height', () => {
  for (const sel of ['.agch-app .agch-crows--inventory {', '  .agch-app .agch-crows--inventory {', '  .agch-app .agch-crows--inventory .agch-act {', '.agch-app .agch-crows .agch-act--stash.ag-btn {']) {
    const l = line(sel);
    assert.ok(l, sel);
    assert.match(l, /--agch-sq/, sel);
    assert.doesNotMatch(l, /--ag-control-h-sm/, sel);
  }
  assert.match(css, /@media \(pointer: coarse\) \{ \.agch-app \{ --agch-sq: calc\(2rem \* var\(--ag-control-scale\)\); \} \}/);
  assert.match(css, /\.agch-app \{ --agch-sq: var\(--ag-control-h-sm\); \}/, 'a mouse device keeps the control height');
});
