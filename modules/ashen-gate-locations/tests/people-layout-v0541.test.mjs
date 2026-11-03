/** 0.54.1 People layout: the row cannot collapse to one letter per line. CSS text and markup checks (mocked; nothing is drawn). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rule = sel => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[1] : ''; };
const ui = fs.readFileSync(new URL('../scripts/people-ui.mjs', import.meta.url), 'utf8');

test('the row button may shrink (min-width 0) and the name cell keeps a minimum width and wraps at spaces', () => {
  assert.match(rule('.agl-prow > .agl-prow__row'), /min-width:\s*0/); assert.match(rule('.agl-prow > .agl-prow__row'), /flex:\s*1 1 0/);
  assert.match(rule('.agl-prow__main'), /min-width:\s*7rem/);
  assert.match(rule('.agl-prow__main .ag-row__title, .agl-prow__main .ag-row__meta'), /word-break:\s*normal/);
  assert.doesNotMatch(css, /word-break:\s*break-all|writing-mode/);
  assert.match(rule('.agl-prow__reveal'), /white-space:\s*nowrap/); assert.match(rule('.agl-prow__reveal'), /flex:\s*0 0 auto/);
  assert.match(rule('.agl-prow__chips'), /flex-wrap:\s*wrap/);
});
test('the People split defines its columns: a 17 to 22rem list, a detail that may shrink, and one column when narrow', () => {
  assert.match(rule('.agl-people--split'), /grid-template-columns:\s*minmax\(17rem, 22rem\) minmax\(0, 1fr\)/);
  assert.match(css, /@container \(max-width: 40rem\) \{ \.agl-people--split \{ grid-template-columns: minmax\(0, 1fr\); \} \}/);
});
test('row markup: chips live inside the name cell, not beside it; the Reveal button is a sibling with its own label', () => {
  const row = ui.slice(ui.indexOf('  rowHtml(e) {'), ui.indexOf('// ---------- detail'));
  assert.match(row, /agl-prow__row/); assert.match(row, /agl-prow__chips/); assert.doesNotMatch(row, /ag-row__end/);
  assert.ok(row.indexOf('agl-prow__chips') < row.indexOf('</button>'), 'chips are inside the row button');
  assert.match(row, /aria-label="Reveal \$\{esc\(e\.name\)\} to players…"/);
  assert.match(ui, /agl-people--split ag-split/);
});
test('other People surfaces: wrapping fields, bulk columns, cards and the dialog all have shrinkable cells', () => {
  assert.match(rule('.agl-pfield'), /flex-wrap:\s*wrap/); assert.match(rule('.agl-pfield__body'), /flex:\s*1 1 14rem/); assert.match(rule('.agl-pfield__body'), /min-width:\s*0/);
  assert.match(rule('.agl-pbulk__cols'), /minmax\(14rem, 1fr\)/);
  assert.match(rule('.agl-person__grid'), /minmax\(min\(100%, 22rem\), 1fr\)/); assert.match(rule('.agl-person__text'), /min-width:\s*0/);
  assert.match(rule('.agl-person__facts dd'), /overflow-wrap:\s*anywhere/);
  assert.match(rule('.agp-pick'), /min-width:\s*0/); assert.match(rule('.agp-dialog__list'), /overflow:\s*auto/); assert.match(rule('.agp-dialog__tools'), /flex-wrap:\s*wrap/);
});
