import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {windowHtml, summaryText, createLabel, updateSummary, formatValue, readControl, HELP_HTML} from '../scripts/view.mjs';
import {DEFAULT_OPTIONS} from '../scripts/detect.mjs';

const MODULE_VERSION = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')).version;
const base = {version: MODULE_VERSION, gm: true, sceneName: 'Crypt', options: DEFAULT_OPTIONS, result: null, notes: [], autoCount: 0, lastBatch: null};
const result = {walls: [{door: false}, {door: false}, {door: true}], doors: 1, skipped: 0};

test('header carries the brand, version and Help; footer has Close left and Create right', () => {
  const html = windowHtml(base);
  assert.match(html, /<span class="ag-header__brand">Ashen Gate<\/span> \| Auto Walls/);
  assert.ok(html.includes(`v${MODULE_VERSION}`));
  assert.match(html, /data-action="help"/);
  const footer = html.slice(html.indexOf('<footer'));
  assert.ok(footer.indexOf('data-action="close"') < footer.indexOf('data-action="create"'));
  assert.match(footer, /ag-btn--primary" data-action="create" disabled/);
});

test('Create is enabled and names the count once there is a preview', () => {
  const html = windowHtml({...base, result});
  assert.match(html, /data-action="create">/);
  assert.equal(createLabel({result}), 'Create 3 walls');
  assert.equal(summaryText({result}), '2 walls, 1 door');
  assert.equal(summaryText({result: {walls: [], doors: 0, skipped: 4}}), 'No new walls (4 walls already there)');
  assert.equal(summaryText({busy: true}), 'Finding walls…');
  assert.equal(summaryText({error: 'x'}), 'Nothing to preview');
});

test('players never get an enabled Create', () => {
  assert.match(windowHtml({...base, gm: false, result}), /data-action="create" disabled/);
});

test('Undo and Remove appear only when this scene has auto walls', () => {
  assert.ok(!windowHtml(base).includes('remove-all'));
  const html = windowHtml({...base, autoCount: 12, lastBatch: {count: 5}});
  assert.match(html, /Undo last 5 walls/);
  assert.match(html, /Remove auto walls…/);
});

test('every control is labelled; radios are kit radio groups; text is escaped', () => {
  const html = windowHtml({...base, sceneName: '<b>x</b>', error: 'bad & <worse>'});
  assert.ok(!html.includes('<b>x</b>'));
  assert.ok(html.includes('bad &amp; &lt;worse&gt;'));
  assert.equal((html.match(/role="radiogroup"/g) ?? []).length, 2);
  assert.equal((html.match(/<input type="range"/g) ?? []).length, 6);
  assert.ok(!/<button\b[^>]*\stitle=/.test(html));
});

test('updateSummary changes the status and the button in place', () => {
  const els = {};
  const el = sel => (els[sel] ??= {textContent: '', disabled: true});
  const root = {querySelector: el};
  updateSummary(root, {...base, result});
  assert.equal(els['[data-agaw-summary]'].textContent, '2 walls, 1 door');
  assert.equal(els['[data-agaw-status]'].textContent, '3 to make');
  assert.equal(els['[data-agaw-create]'].textContent, 'Create 3 walls');
  assert.equal(els['[data-action="create"]'].disabled, false);
});

test('formatValue and readControl', () => {
  assert.equal(formatValue('sensitivity', 5), '+5');
  assert.equal(formatValue('detail', 16), '16 px per square');
  assert.equal(formatValue('speck', 0), 'Off');
  assert.equal(readControl({type: 'checkbox', checked: true}), true);
  assert.equal(readControl({type: 'range', value: '12'}), 12);
  assert.equal(readControl({type: 'select-one', value: 'half'}), 'half');
});

test('Help names the same controls as the window', () => {
  for (const name of ['Floor outline', 'Drawn lines', 'Sensitivity', 'Straighten', 'Snap to grid', 'Suggest doors', 'Remove auto walls…', 'Skip walls already there']) {
    assert.ok(HELP_HTML.includes(name), name);
    assert.ok(windowHtml({...base, autoCount: 1}).includes(name), name);
  }
});
