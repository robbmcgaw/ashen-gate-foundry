import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const CSS = new URL('../../modules/ashen-gate-manager/styles/ag-ui.css', import.meta.url);

// Reads the kit stylesheet as text (no browser): proves the rule exists and stays inside the coarse-pointer query.
const css = fs.readFileSync(CSS, 'utf8');
const block = css.match(/@media \(pointer: coarse\) \{([\s\S]*?)\n\}/)?.[1] ?? '';

test('kit has a (pointer: coarse) block that raises controls to 44px', () => {
  assert.ok(block, 'coarse block present');
  for (const t of ['--ag-control-h', '--ag-control-h-sm', '--ag-icon-btn']) {
    assert.match(block, new RegExp(`${t}: max\\(44px`), `${t} is at least 44px`);
  }
});

test('the coarse block only sets size tokens, so a mouse device is untouched', () => {
  const decls = [...block.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]);
  assert.ok(decls.length > 0);
  assert.ok(decls.every(d => /^--ag-(control-h|control-h-sm|icon-btn|row-h)$/.test(d)), decls.join());
  assert.equal(css.split('@media (pointer: coarse)').length - 1, 1, 'one coarse query only');
});

test('the coarse block leaves --ag-icon-chip alone (decoration, not a tap target)', () => {
  assert.doesNotMatch(block, /--ag-icon-chip/);
});
