import test from 'node:test';
import assert from 'node:assert/strict';
import {DIALOGS} from './kit-path.mjs';
import {FakeDocument} from './fake-dom.mjs';
const {helpSections, helpContent, helpTitleMatches, bindHelp, helpDialog} = await import(DIALOGS);

const HTML = '<p>Intro.</p><h2>For the GM</h2><h3>Places: make one</h3><p>Type a name.</p><details class="x"><summary>Inner</summary><p>Nested.</p></details>'
  + '<h3>Places: who sees it</h3><p>Hidden or Revealed.</p><h3>People</h3><p>[TEST] NPCs.</p><details><summary>Travel</summary><p>Days on the road.</p></details><p>Tail.</p>';
// (Travel sits under the People heading, so it is flattened into that section.)

test('helpSections splits at top-level h2, h3 and details, and never keeps a fold in a fold', () => {
  const s = helpSections('<p>Intro.</p><h3>Places: make one</h3><p>a</p><div><details><summary>Inner</summary><p>n</p></details></div><details><summary>Also</summary>x</details><h2>GM</h2><p>g</p><details><summary>Travel</summary><p>t</p></details><p>Tail.</p>');
  assert.deepEqual(s.map(x => [x.kind, x.title]), [['plain', ''], ['fold', 'Places: make one'], ['group', 'GM'], ['plain', ''], ['fold', 'Travel'], ['plain', '']]);
  assert.match(s[1].html, /<div class="ag-help__sub"><h4>Inner<\/h4><p>n<\/p><\/div>/);
  assert.doesNotMatch(s[1].html, /<details/);
  assert.match(s[1].html, /<h4>Also<\/h4>x/, 'a top-level fold under an h3 stays in that section');
  assert.equal(s[4].html, '<p>t</p>');
});

test('helpSections reads help wrapped in one outer div, and a details body wrapped in the kit fold body', () => {
  const s = helpSections('<div class="x-help"><details open><summary>What it does</summary><p>a</p></details><details><summary>Plan</summary><div class="ag-fold__body"><p>b</p></div></details></div>');
  assert.deepEqual(s.map(x => [x.kind, x.title, x.html]), [['fold', 'What it does', '<p>a</p>'], ['fold', 'Plan', '<p>b</p>']]);
  assert.deepEqual(helpSections('<div>a</div><h3>b</h3>').map(x => x.kind), ['plain', 'fold'], 'two top-level blocks are not unwrapped');
  assert.match(helpContent('<div><details><summary>Quick start</summary>q</details><details><summary>B</summary>b</details></div>', {tab: 'B'}), /<details class="ag-fold ag-help__fold" open><summary class="ag-fold__summary"><span class="ag-fold__title">Quick start/, 'a module\'s own overview fold always opens');
});

test('selectedTabLabels reads the selected tabs without their counts', async () => {
  const {selectedTabLabels} = await import(DIALOGS);
  const doc = new FakeDocument();
  const root = doc.createElement('div');
  const tab = (label, on) => { const t = doc.createElement('button', {role: 'tab', 'aria-selected': String(on)}); t.textContent = label; return t; };
  root.append(tab('Places', true), tab('People', false), tab('Quests 12', true));
  assert.deepEqual(selectedTabLabels(root), ['Places', 'Quests']);
  assert.deepEqual(selectedTabLabels(null), []);
});

test('helpSections copes with void tags, self-closing tags and no headings at all', () => {
  assert.deepEqual(helpSections('<p>One<br>two<img src="x.webp"/></p><h3>Next</h3><p>x</p>').map(x => x.kind), ['plain', 'fold']);
  assert.deepEqual(helpSections('<p>Only text.</p>').map(x => x.kind), ['plain']);
  assert.deepEqual(helpSections(''), []);
});

test('helpTitleMatches: a tab label matches its own sections only', () => {
  assert.equal(helpTitleMatches('Places: who sees it', 'Places'), true);
  assert.equal(helpTitleMatches('<strong>People</strong>', 'People'), true);
  assert.equal(helpTitleMatches('The Codex', 'Places'), false);
  assert.equal(helpTitleMatches('Placeshifting', 'Places'), false);
  assert.equal(helpTitleMatches('GM Setup', 'gm setup'), true);
  assert.equal(helpTitleMatches('Anything', ''), false);
});

test('helpContent opens Getting started and the current tab, adds search for three folds or more', () => {
  const html = helpContent(HTML, {tab: 'Places', start: ['Open a place.', 'Press <strong>Reveal</strong>.']});
  const folds = [...html.matchAll(/<details class="ag-fold ag-help__fold"([^>]*)><summary class="ag-fold__summary">(?:<span class="ag-fold__title">|<h3>)([^<]*)</g)].map(m => [m[2], /\bopen\b/.test(m[1]), /data-ag-help-current/.test(m[1])]);
  assert.deepEqual(folds, [['Getting started', true, false], ['Places: make one', true, true], ['Places: who sees it', true, true], ['People', false, false]]);
  assert.ok(html.indexOf('Intro.') < html.indexOf('Getting started'), 'the intro stays first');
  assert.match(html, /<ol><li>Open a place\.<\/li><li>Press <strong>Reveal<\/strong>\.<\/li><\/ol>/);
  assert.match(html, /type="search" class="ag-help__query"[^>]*aria-label="Search help"/);
  assert.match(html, /<h2 class="ag-help__group">For the GM<\/h2>/);
});

test('helpContent with no tab match and no Getting started opens the first fold; short help has no search', () => {
  const html = helpContent('<h3>A</h3><p>a</p><h3>B</h3><p>b</p>', {tab: 'Nope'});
  assert.match(html, /<details class="ag-fold ag-help__fold" open><summary class="ag-fold__summary"><h3>A<\/h3>/, 'an h3 section keeps its heading');
  assert.match(html, /<details class="ag-fold ag-help__fold"><summary class="ag-fold__summary"><h3>B</);
  assert.doesNotMatch(html, /ag-help__query/);
});

// A small help tree in the fake DOM: folds carry their text in textContent.
function fakeHelp() {
  const doc = new FakeDocument();
  const help = doc.createElement('div', {class: 'ag-help'});
  const input = doc.createElement('input', {class: 'ag-help__query', type: 'search'});
  const empty = doc.createElement('p', {class: 'ag-help__empty'});
  empty.hidden = true;
  const fold = (title, text, open, current) => { const f = doc.createElement('details', {class: 'ag-fold ag-help__fold', ...(current ? {'data-ag-help-current': 'true'} : {})}); f.open = open; f.textContent = `${title} ${text}`; return f; };
  const a = fold('Places', 'Reveal a place to players', true, true), b = fold('People', 'NPCs imported', false), c = fold('Travel', 'Days on the road', false);
  const group = doc.createElement('h2', {class: 'ag-help__group'}); group.textContent = 'For the GM';
  let scrolled = 0; a.scrollIntoView = () => { scrolled++; };
  help.append(input, empty, group, a, b, c);
  return {help, input, empty, group, a, b, c, scrolled: () => scrolled};
}

test('bindHelp: search shows and opens only matching folds, clearing puts them back; Enter never submits', () => {
  const t = fakeHelp();
  bindHelp(t.help);
  assert.equal(t.scrolled(), 1, 'the current tab fold is scrolled into view');
  t.input.value = 'road'; t.input.dispatch('input');
  assert.deepEqual([t.a, t.b, t.c].map(f => [f.hidden, f.open]), [[true, false], [true, false], [false, true]]);
  assert.equal(t.group.hidden, true);
  assert.equal(t.empty.hidden, true);
  t.input.value = 'zzz'; t.input.dispatch('input');
  assert.equal(t.empty.hidden, false, 'no match says so');
  t.input.value = ''; t.input.dispatch('input');
  assert.deepEqual([t.a, t.b, t.c].map(f => [f.hidden, f.open]), [[false, true], [false, false], [false, false]]);
  assert.equal(t.empty.hidden, true);
  assert.equal(t.input.dispatch('keydown', {key: 'Enter'}).defaultPrevented, true);
});

test('bindHelp wires once even when both the render callback and the render hook call it', () => {
  const t = fakeHelp();
  bindHelp(t.help); bindHelp(t.help);
  assert.equal(t.input.listeners.input.length, 1);
  assert.doesNotThrow(() => bindHelp(null));
});

test('helpDialog opens a resizable help window, wires it from render, and removes its hook', async () => {
  let seen; const hooks = [];
  globalThis.Hooks = {on: (name, fn) => { hooks.push(name); return 7; }, off: (name, id) => { hooks.push(`off:${name}:${id}`); }};
  globalThis.foundry = {applications: {api: {DialogV2: {prompt: async o => { seen = o; o.render({}, {element: fakeHelp().help}); return 'ok'; }}}}};
  assert.equal(await helpDialog('Codex help', HTML, {tab: 'People'}), 'ok');
  assert.deepEqual(seen.classes, ['ag-app', 'ag-dialog', 'ag-dialog--help']);
  assert.equal(seen.window.title, 'Codex help');
  assert.equal(seen.window.resizable, true);
  assert.equal(seen.ok.label, 'Close');
  assert.match(seen.content, /data-ag-help-current="true"><summary class="ag-fold__summary"><h3>People</);
  assert.deepEqual(hooks, ['renderDialogV2', 'off:renderDialogV2:7']);
  delete globalThis.Hooks; delete globalThis.foundry;
});
