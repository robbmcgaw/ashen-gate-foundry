import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../styles/utilities.css', import.meta.url), 'utf8');

test('touch: the check bar is a display, so its height does not follow the 44px control height', () => {
  const bar = css.split('\n').find(l => l.startsWith('.ag-utilities .agu-checkbar {'));
  assert.match(bar, /height:var\(--ag-control-h-sm\)/, 'a mouse device keeps the control height');
  assert.match(css, /@media \(pointer: coarse\) \{\.ag-utilities \.agu-checkbar \{height:calc\(1\.75rem \* var\(--ag-control-scale\)\);\}\}/);
});
