/**
 * 0.76.11: the HP block's rest buttons and exhaustion stepper are 24px targets with 13px text, wrap instead of hiding,
 * and keep their actions. Mocked Foundry: this proves markup and the stylesheet text, not the live layout.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users, FakeActorSheetV2} from './foundry-mock.mjs';
import {createHubSheetClass} from '../scripts/sheet.mjs';

const Hub = createHubSheetClass(FakeActorSheetV2);
const css = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
async function render(user = users.owner) {
  installGlobals({user, modules: {}, settings: {compactMode: true}});
  globalThis.document = {documentElement: {dataset: {}}};
  const sheet = new Hub({document: makeActor()});
  return sheet._renderHTML();
}
const rule = sel => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `rule ${sel}`); return css.slice(i, css.indexOf('}', i)); };

test('rest buttons: one labelled group, same actions, named for assistive tech', async () => {
  const html = await render();
  assert.match(html, /<span class="agch-rest" role="group" aria-label="Rest">/);
  assert.match(html, /data-action="rest" data-type="short"[^>]*data-tooltip="Short Rest[^"]*" aria-label="Short Rest"/);
  assert.match(html, /data-action="rest" data-type="long"[^>]*data-tooltip="Long Rest[^"]*" aria-label="Long Rest"/);
  assert.match(html, /<span>Short<\/span>/); assert.match(html, /<span>Long<\/span>/);
  assert.ok(!/agch-pill--hd[^>]*>(?:(?!<\/span><\/span>).)*data-action="rest"/s.test(html), 'rests are not inside the hit dice badge');
});

test('exhaustion stepper: visible word, level as text, icon-only buttons carry aria-label and tooltip', async () => {
  const html = await render();
  assert.match(html, /<span class="agch-exh__label">Exhaustion<\/span>/);
  assert.match(html, /<span class="agch-stepper" role="group" aria-label="Exhaustion level">/);
  assert.match(html, /<b aria-label="Level \d+ of \d+">\d+<\/b>/);
  for (const [step, title] of [['-1', 'Reduce exhaustion'], ['1', 'Increase exhaustion']])
    assert.match(html, new RegExp(`data-action="exhaustion" data-step="${step}" data-tooltip="${title}" aria-label="${title}"`));
});

test('sizes: every button in the block is at least 24px (control-h-sm) and text is at least the 13px token', () => {
  assert.match(rule('.agch-app .agch-rest .agch-restbtn'), /min-height: var\(--ag-control-h-sm\)/);
  assert.match(rule('.agch-app .agch-rest .agch-restbtn'), /font-size: var\(--ag-text-xs\)/);
  const st = rule('.agch-app .agch-stepper .ag-btn');
  for (const p of ['width', 'min-width', 'min-height', 'height']) assert.match(st, new RegExp(`(?:^|\\s)${p}: var\\(--ag-control-h-sm\\)`));
  assert.doesNotMatch(css, /\.agch-pill \.ag-btn \{[^}]*min-height: 0/, 'the old collapsed pill buttons are gone');
});

test('wrap rule: the groups are flex items of a wrapping row, nothing is hidden at narrow widths', () => {
  assert.match(rule('.agch-app .agch-hp__row, .agch-app .agch-hp__adjust'), /flex-wrap: wrap/);
  assert.doesNotMatch(rule('.agch-app .agch-rest'), /display: none/);
});

test('death save at 0 HP sits inside the wrapping HP row, 24px, same action; absent above 0 HP', async () => {
  installGlobals({user: users.owner, modules: {}, settings: {compactMode: true}});
  globalThis.document = {documentElement: {dataset: {}}};
  const zero = makeActor(); zero.system.attributes.hp.value = 0;
  const html = await new Hub({document: zero})._renderHTML();
  const row = html.slice(html.indexOf('agch-hp__row">'));
  const end = row.indexOf('</div>');
  assert.ok(row.slice(0, end).includes('data-action="roll-death"'), 'inside .agch-hp__row');
  assert.match(row, /<span class="agch-death"[^>]*><button type="button" class="ag-btn ag-btn--sm"[^>]*data-action="roll-death"/);
  assert.match(css, /\.agch-app \.agch-death \{ display: inline-flex; \}/);
  assert.ok(!(await render()).includes('data-action="roll-death"'), 'not shown above 0 HP');
});
