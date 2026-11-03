/** 0.75.2: NPC sheet condition icons are fixed-size at every width and the Conditions section contains its own overflow. Mocked Foundry and CSS text: proves the rules and markup, not the live Forge window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor} from './foundry-mock.mjs';
import * as conds from '../scripts/conditions.mjs';

const CSS = fs.readFileSync(new URL('../styles/npc-sheet.css', import.meta.url), 'utf8');

/** The CSS with every @container / @media block removed, so a rule found here is unconditional. */
function unconditional(css) {
  let out = '', i = 0;
  while (i < css.length) {
    const at = css.slice(i).search(/@(container|media)[^{]*\{/);
    if (at < 0) { out += css.slice(i); break; }
    out += css.slice(i, i + at);
    let j = css.indexOf('{', i + at), depth = 1; j++;
    while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
    i = j;
  }
  return out;
}
const rule = (css, sel) => css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.trim()).filter(r => r.startsWith(sel + ' {')).join(' ');

test('the condition icon size rule is unconditional and sets explicit size, flex none and object-fit', () => {
  const flat = unconditional(CSS), r = rule(flat, '.agnpc-app .agnpc-conds img');
  assert.ok(r, 'img rule exists outside every @container/@media block');
  for (const re of [/width: 1\.25rem/, /height: 1\.25rem/, /max-width: 1\.25rem/, /max-height: 1\.25rem/, /flex: none/, /object-fit: contain/]) assert.match(r, re);
});

test('the Conditions section contains its overflow and is not lifted above its siblings', () => {
  const r = rule(unconditional(CSS), '.agnpc-app .agnpc-conds');
  assert.match(r, /position: static/); assert.match(r, /max-height: 20rem/); assert.match(r, /overflow-y: auto/);
  assert.doesNotMatch(r, /position: (absolute|fixed|sticky|relative)|z-index/);
  const chips = rule(unconditional(CSS), '.agnpc-app .agnpc-conds__chips');
  assert.match(chips, /max-height: 12rem/); assert.match(chips, /overflow-y: auto/);
});

test('every condition img in the markup carries explicit width and height, with 0 and with several conditions', async () => {
  installGlobals();
  for (const statuses of [[], ['prone'], ['prone', 'blinded', 'poisoned', 'stunned']]) {
    const me = makeActor({statuses});
    const html = conds.conditionsStripHtml({actor: me, editable: true, sheet: {}});
    assert.match(html, /agnpc-conds__title">Conditions <span class="ag-badge"[^>]*>\d+</);
    const imgs = html.match(/<img\b[^>]*>/g) ?? [];
    assert.equal(imgs.length > 0 || statuses.length === 0, true);
    for (const t of imgs) assert.match(t, /width="20" height="20"/);
    if (!statuses.length) assert.match(html, /No conditions/);
  }
});
