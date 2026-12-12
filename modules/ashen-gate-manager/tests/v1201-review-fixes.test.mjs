import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../scripts/main.js', import.meta.url), 'utf8');

test('0.120.1 every change handler that re-runs the import preview reports its errors instead of leaving them unhandled', () => {
  for (const attr of ['data-ag-profile', 'data-ag-supersede', 'data-ag-update-existing', 'data-ag-update-actors']) {
    const at = main.indexOf(`[${attr}]`);
    assert.ok(at > 0, attr);
    const body = main.slice(at, main.indexOf('});', at));
    assert.match(body, /this\.#preview\(\)\.catch\(\s*err\s*=>\s*this\.#fail\(err\)\)/, attr);
  }
});

test('0.120.1 the launcher hooks only the V13+ Items directory render (no dead V12 renderSidebarTab hook)', () => {
  assert.match(main, /Hooks\.on\('renderItemDirectory',addManagerSidebarButton\)/);
  assert.doesNotMatch(main, /Hooks\.on\('renderSidebarTab'/);
});
