/**
 * 0.74.3: each Professions cell is the icon, the name on its own line, then tier and level as kit .ag-badge chips. Mocked Foundry:
 * proves the markup, labels and CSS text, not how it lays out in Forge.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {professionsBox, professionSpoken, PROFESSION_ICON_FALLBACK} from '../scripts/views.mjs';

const CSS = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
const ledger = list => ({'ashen-gate-profession-ledger': {active: true, api: {getProfessions: () => list}}});
const box = list => { installGlobals({user: users.owner, modules: ledger(list)}); return professionsBox(makeActor()); };
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('a cell: icon, name on its own line, tier chip and level chip', () => {
  const b = box([{professionId: 'P1', name: 'Archaeology', level: 1, tier: 'Apprentice'}]);
  assert.match(b, /<span class="agch-profbox__row"><i class="fa-solid [^"]* agch-profbox__icon" aria-hidden="true"><\/i><span class="agch-profbox__text"><span class="agch-profbox__name">Archaeology<\/span><span class="agch-profbox__tags"><span class="ag-badge ag-badge--accent agch-profbox__tier">Apprentice<\/span><span class="ag-badge agch-profbox__level">Level 1<\/span><\/span><\/span><\/span>/);
  assert.doesNotMatch(b, /Archaeology - /, 'no run-on text string');
  assert.match(text(b), /Archaeology Apprentice Level 1/, 'chips carry text');
});

test('no tier: only the level chip', () => {
  const b = box([{professionId: 'P1', name: 'Herbalism', level: 2}]);
  assert.doesNotMatch(b, /agch-profbox__tier/);
  assert.equal((b.match(/agch-profbox__level/g) ?? []).length, 1);
});

test('still one real button; aria-label reads "Archaeology, Apprentice, Level 1"; tooltip as before', () => {
  const b = box([{professionId: 'P1', name: 'Archaeology', level: 1, tier: 'Apprentice'}, {professionId: 'P2', name: 'Mining', level: 3}]);
  const wrap = b.slice(b.indexOf('<div class="agch-profwrap">'));
  assert.equal((wrap.match(/<button /g) ?? []).length, 1);
  assert.match(b, /<button type="button" class="agch-profbox" data-action="ag-jump" data-partner="ashen-gate-profession-ledger"/);
  assert.match(b, /aria-label="Professions: Archaeology, Apprentice, Level 1; Mining, Level 3\. Show Ashen Gate → Professions"/);
  assert.match(b, /data-tooltip="Show Ashen Gate → Professions"/);
  assert.equal(professionSpoken({name: 'Mining', level: 3, tier: ''}), 'Mining, Level 3');
});

test('names are escaped; unknown profession keeps the toolbox icon; empty state kept', () => {
  assert.match(box([{professionId: 'X', name: '<b>[TEST] Stargazing</b>', level: 1}]), new RegExp(`${PROFESSION_ICON_FALLBACK} agch-profbox__icon[\\s\\S]*&lt;b&gt;`));
  assert.match(box([]), /No professions yet\./);
});

test('CSS: grid collapses when narrow, cells stretch to equal height, name wraps, chips wrap as a group and never clip', () => {
  assert.match(CSS, /@container agch-prof \(max-width: 16rem\) \{ \.agch-app \.agch-profbox \{ grid-template-columns: minmax\(0, 1fr\); \} \}/);
  const grid = CSS.match(/\.agch-profbox \{[^}]*\}/)[0];
  assert.doesNotMatch(grid, /align-items: (start|flex-start|center)/, 'grid rows stretch, so cells in a row are equal height');
  assert.match(CSS.match(/\.agch-profbox__row \{[^}]*\}/)[0], /display: flex[^}]*min-width: 0/);
  assert.match(CSS, /\.agch-profbox__text \{[^}]*flex-direction: column[^}]*min-width: 0/);
  assert.match(CSS, /\.agch-profbox__name \{[^}]*overflow-wrap: break-word/);
  assert.match(CSS, /\.agch-profbox__tags \{[^}]*display: flex; flex-wrap: wrap/);
  assert.match(CSS, /\.agch-profbox__tags \.ag-badge \{[^}]*white-space: normal/);
  for (const m of CSS.match(/\.agch-profbox[_a-z]* \{[^}]*\}/g)) assert.doesNotMatch(m, /text-overflow|nowrap/);
});
