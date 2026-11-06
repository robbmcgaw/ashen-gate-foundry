/**
 * 0.76.8: the Overview Professions box is one profession per line again (icon, then "Name - Tier - Level n"): no grid, no chips,
 * wraps inside the row. Mocked Foundry: proves the markup and CSS text, not how it lays out in Forge.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {professionsBox, professionSpoken} from '../scripts/views.mjs';

const CSS = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
const LIST = [{professionId: 'P1', name: 'Archaeology', level: 1, tier: 'Apprentice'}, {professionId: 'P2', name: 'Mining', level: 3}, {professionId: 'P3', name: '<b>[TEST] Stargazing</b>', level: 2, tier: 'Master'}];
const box = list => { installGlobals({user: users.owner, modules: {'ashen-gate-profession-ledger': {active: true, api: {getProfessions: () => list}}}}); return professionsBox(makeActor()); };

test('one row per profession, each one line of text, same data as the Ledger gives', () => {
  const b = box(LIST);
  assert.equal((b.match(/class="agch-profbox__row"/g) ?? []).length, 3);
  assert.equal((b.match(/class="agch-profbox__name"/g) ?? []).length, 3);
  assert.match(b, /<span class="agch-profbox__name">Archaeology - Apprentice - Level 1<\/span>/);
  assert.match(b, /<span class="agch-profbox__name">Mining - Level 3<\/span>/, 'no tier: left out');
  assert.match(b, /&lt;b&gt;\[TEST\] Stargazing&lt;\/b&gt; - Master - Level 2/, 'escaped');
});

test('no grid, chips, tags or text block on the card', () => {
  const b = box(LIST);
  assert.doesNotMatch(b, /ag-badge|agch-profbox__tags|agch-profbox__text|agch-profbox__tier|agch-profbox__level/);
  assert.doesNotMatch(CSS, /agch-profbox[^{]*\{[^}]*grid-template-columns/);
  assert.doesNotMatch(CSS, /container-type: inline-size; container-name: agch-prof|@container agch-prof/);
  assert.doesNotMatch(CSS, /agch-profbox__(tags|text|tier)/);
});

test('still one real button with the spoken label and tooltip; empty state kept', () => {
  const b = box(LIST), wrap = b.slice(b.indexOf('<div class="agch-profwrap">'));
  assert.equal((wrap.match(/<button /g) ?? []).length, 1);
  assert.match(b, /data-action="ag-jump" data-partner="ashen-gate-profession-ledger"/);
  assert.match(b, /aria-label="Professions: Archaeology, Apprentice, Level 1; Mining, Level 3; /);
  assert.match(b, /data-tooltip="Show Ashen Gate → Professions"/);
  assert.equal(professionSpoken(LIST[1]), 'Mining, Level 3');
  assert.match(box([]), /No professions yet\./);
});

test('CSS: rows stack in one column and the text wraps inside the row without clipping', () => {
  assert.match(CSS.match(/\.agch-profbox \{[^}]*\}/)[0], /display: block/);
  assert.match(CSS.match(/\.agch-profbox__row \{[^}]*\}/)[0], /display: flex[^}]*min-width: 0/);
  assert.match(CSS, /\.agch-profbox__name \{[^}]*min-width: 0[^}]*overflow-wrap: break-word/);
  for (const m of CSS.match(/\.agch-profbox[_a-z]* \{[^}]*\}/g)) assert.doesNotMatch(m, /text-overflow|nowrap/);
});
