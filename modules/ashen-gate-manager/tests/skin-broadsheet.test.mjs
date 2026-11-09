// Broadsheet look-specific checks (docs/skin-contract.md section 6). The generic skin rules are in skins-contract.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import BROADSHEET from '../scripts/skins/broadsheet.js';

const css=readFileSync(new URL('../styles/skins/broadsheet.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
test('Broadsheet: burnt-orange accent (dark exact, light deepened to reach 4.5:1 on paper and on its own soft fill); light is the default mode',()=>{
  assert.equal(BROADSHEET.modes.dark.accent,'#ff7d45');assert.equal(BROADSHEET.modes.light.accent,'#a53a0e');assert.equal(BROADSHEET.defaultMode,'light');
});
test('Broadsheet: flat and square, serif display, sizes never below the 13px floor in either size set',()=>{
  assert.match(css,/--ag-radius-window: 0;/);assert.match(css,/--ag-shadow: 0 0 0 transparent;/);
  assert.match(css,/"AG Instrument Serif"/);assert.match(css,/"AG Instrument Sans"/);
  for(const m of css.matchAll(/--ag-text-(?:xs|sm|md|lg|xl): calc\(([\d.]+)px/g))assert.ok(Number(m[1])>=13,m[0]);
});
