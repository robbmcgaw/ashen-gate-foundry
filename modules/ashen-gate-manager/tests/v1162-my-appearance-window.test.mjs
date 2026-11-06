// My Appearance window (0.116.0): applies at once, sections, readouts, keyboard and focus, GM-only world mode. Uses the kit's mocked DOM and a real
// controller over fake settings; proves the logic and the markup contract, not the live look (open My Appearance in Forge and drag a slider).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {FakeDocument, FakeElement} from '../../../scripts/kit-tests/fake-dom.mjs';
import {createAppearanceController} from '../scripts/appearance.js';
import {AP_TABS, tabsFor, knownTab, buildRows, buildContext, reportHtml, adjustHtml, refreshInPlace, bindAppearance, copyText} from '../scripts/my-appearance-view.js';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const settings = (isGM = false) => {
  const store = new Map([['worldSkin', 'ag-tiles']]);
  const c = createAppearanceController({currentUser: () => ({id: 'u', isGM}), getSetting: k => store.get(k) ?? '', setSetting: async (k, v) => { store.set(k, v); }});
  return {c, store};
};

test('five sections, at most six tabs, the world window has no Skin tab, unknown tabs fall back', () => {
  assert.deepEqual(AP_TABS.map(t => t.label), ['Skin', 'Colours', 'Type & size', 'Spacing & shape', 'Accessibility']);
  assert.ok(AP_TABS.length <= 6);
  assert.deepEqual(tabsFor('world').map(t => t.id), ['colours', 'type', 'spacing', 'accessibility']);
  assert.equal(knownTab('nope'), 'skin'); assert.equal(knownTab('skin', 'world'), 'colours'); assert.equal(knownTab('type', 'world'), 'type');
});

test('rows: each section lists its own controls, a set value shows as changed, defaults come from the skin', async () => {
  const {c} = settings();
  const colours = buildRows(c, {tab: 'colours'});
  assert.deepEqual(colours.map(r => r.id), ['accentHue', 'accentSat', 'accentLight', 'surfaceShift', 'textShift']);
  assert.ok(colours.every(r => r.changed === false && r.isRange));
  assert.equal(colours[0].value, 172, 'the Tiles accent hue (dark, the default mode)');
  assert.deepEqual(buildRows(c, {tab: 'type'}).map(r => r.id), ['fontScale', 'headingScale', 'lineScale', 'letterSpacing']);
  assert.deepEqual(buildRows(c, {tab: 'spacing'}).map(r => r.id), ['spaceScale', 'controlScale', 'radiusScale', 'controlRound', 'borderWidth', 'borderStrength', 'shadowStrength']);
  const acc = buildRows(c, {tab: 'accessibility'});
  assert.deepEqual(acc.map(r => [r.id, r.isChoice, r.isSwitch]), [['contrastBoost', true, false], ['reduceMotion', false, true], ['lowEffects', false, true]]);
  assert.deepEqual(acc[0].choices.map(x => x.id), ['standard', 'enhanced', 'maximum']); assert.equal(acc[0].choices[0].checked, true);
  await c.setOverrides({fontScale: 130, contrastBoost: 'enhanced', lowEffects: true});
  const type = buildRows(c, {tab: 'type'}); assert.equal(type[0].value, 130); assert.equal(type[0].changed, true); assert.equal(type[0].valueText, '130'); assert.equal(type[3].valueText, '0.000');
  const after = buildRows(c, {tab: 'accessibility'});
  assert.equal(after[0].choices.find(x => x.checked).id, 'enhanced'); assert.equal(after[2].checked, true); assert.equal(after[1].checked, false);
  assert.equal(after[0].resetLabel, 'Reset Contrast boost');
});

test('a limited setting carries the reason on its own row', async () => {
  const {c} = settings();
  await c.setOverrides({surfaceShift: 20});
  const row = buildRows(c, {tab: 'colours'}).find(r => r.id === 'surfaceShift');
  assert.match(row.note, /Background lightness limited to .* so text keeps 4\.5:1 contrast\./);
  assert.equal(row.value, 20, 'the control still shows what was asked; the note says what is used');
});

test('world mode reads and shows the GM\'s defaults, not the person\'s values', async () => {
  const {c} = settings(true);
  await c.setOverrides({fontScale: 120}); await c.setWorldOverrides({fontScale: 140, spaceScale: 80});
  assert.equal(buildRows(c, {mode: 'world', tab: 'type'})[0].value, 140);
  assert.equal(buildRows(c, {mode: 'personal', tab: 'type'})[0].value, 120);
  const ctx = buildContext({controller: c, mode: 'world', tab: 'skin'});
  assert.equal(ctx.tab, 'colours'); assert.equal(ctx.isWorld, true); assert.equal(ctx.title, 'Default look for everyone'); assert.equal(ctx.changedCount, 2);
  assert.equal(buildContext({controller: c, tab: 'skin'}).changedCount, 1);
});

test('the contrast readout and the "kept readable" note say it in words, escape text, and are never colour alone', async () => {
  const {c} = settings();
  const ok = reportHtml(c.getAdjustments());
  assert.match(ok, /Text on background/); assert.match(ok, /needs 4\.5:1/); assert.match(ok, /Pass/);
  assert.doesNotMatch(ok, /Below target/);
  const bad = reportHtml({report: [{id: 'x', label: '<b>Odd</b>', ratio: 2.04, target: 4.5, pass: false}]});
  assert.match(bad, /Below target/); assert.match(bad, /2\.0:1/); assert.doesNotMatch(bad, /<b>Odd/); assert.match(bad, /&lt;b&gt;/);
  assert.match(bad, /<i class="fa-solid fa-triangle-exclamation" aria-hidden="true">/, 'an icon and the words, not colour');
  assert.equal(adjustHtml({notes: []}), '');
  assert.match(adjustHtml({notes: [{message: 'Limited <ok>'}]}), /Kept readable[\s\S]*Limited &lt;ok&gt;/);
  assert.match(reportHtml({report: []}), /gives no colours/);
});

function windowDom(tab = 'type') {
  const doc = new FakeDocument(), root = new FakeElement('div', {}, doc); doc.body.append(root);
  const el = (tag, attrs = {}) => { const e = doc.createElement(tag, attrs); return e; };
  const range = id => el('input', {type: 'range', 'data-ap-range': id}), num = id => el('input', {type: 'number', 'data-ap-number': id});
  const reset = id => el('button', {'data-ap-reset': id});
  const ids = ['fontScale', 'headingScale', 'lineScale', 'letterSpacing'];
  for (const id of ids) root.append(range(id), num(id), reset(id), el('small', {'data-ap-note': id}));
  const report = el('div', {'data-ap-report': ''}), adj = el('div', {'data-ap-adjust': ''}), all = el('button', {'data-ap-reset-all': ''});
  root.append(report, adj, all, el('input', {type: 'radio', value: 'standard', 'data-ap-choice': 'contrastBoost'}), el('input', {type: 'radio', value: 'enhanced', 'data-ap-choice': 'contrastBoost'}),
    el('input', {type: 'checkbox', 'data-ap-switch': 'reduceMotion'}), el('input', {type: 'checkbox', 'data-ap-switch': 'lowEffects'}),
    el('button', {'data-ap-tab': 'colours'}), el('button', {'data-ap-copy': ''}), el('button', {'data-ap-paste': ''}), el('button', {'data-ap-done': ''}), el('button', {'data-ap-help': ''}),
    el('input', {type: 'checkbox', 'data-ap-chat': ''}), el('input', {type: 'checkbox', 'data-ap-look': 'ashen-gate-battle-sim'}), el('input', {type: 'radio', 'data-ap-size': '', value: 'comfortable'}));
  return {doc, root, q: s => root.querySelector(s), tab};
}
function wire({mode = 'personal', isGM = false, tab = 'type'} = {}) {
  const {c, store} = settings(isGM), d = windowDom(tab), calls = [];
  const app = {controller: c, mode: () => mode, tab: () => tab, announce: t => calls.push(['announce', t]), restoreFocus: s => calls.push(['focus', s]),
    onTab: id => calls.push(['tab', id]), onSkin: v => calls.push(['skin', v]), onSize: v => calls.push(['size', v]), onChat: v => calls.push(['chat', v]), onLook: (i, v) => calls.push(['look', i, v]),
    onResetAll: () => calls.push(['resetAll']), onCopy: () => calls.push(['copy']), onPaste: () => calls.push(['paste']), onDone: () => calls.push(['done']), onHelp: () => calls.push(['help'])};
  const unbind = bindAppearance(d.root, app);
  const tick = () => new Promise(r => setTimeout(r, 0));
  return {...d, c, store, calls, unbind, tick};
}

test('a slider previews while it moves (nothing saved) and saves when released; the number box follows', async () => {
  const w = wire(), r = w.q('[data-ap-range="fontScale"]'), n = w.q('[data-ap-number="fontScale"]');
  r.value = '125'; r.dispatch('input'); await w.tick();
  assert.equal(n.value, '125', 'twin follows');
  assert.equal(w.c.getOverrides().fontScale, 125, 'every window follows the preview');
  assert.equal(w.store.get('appearanceOverrides'), undefined, 'but nothing is saved yet');
  r.dispatch('change'); await w.tick();
  assert.equal(w.store.get('appearanceOverrides'), '{"fontScale":125}');
});

test('typing a number: out of range is clamped and shown clamped; empty or junk goes back to the stored value; no throw', async () => {
  const w = wire(), n = w.q('[data-ap-number="headingScale"]');
  n.value = '999'; n.dispatch('change'); await w.tick(); await w.tick();
  assert.equal(w.c.getOverrides().headingScale, 160); assert.equal(n.value, '160');
  n.value = ''; n.dispatch('change'); await w.tick();
  assert.equal(n.value, '160', 'an empty box is put back'); assert.equal(w.c.getOverrides().headingScale, 160);
  n.value = 'abc'; assert.doesNotThrow(() => n.dispatch('input'));
});

test('the reset arrow clears one value, puts focus back on that control and leaves the others', async () => {
  const w = wire(); await w.c.setOverrides({fontScale: 120, lineScale: 110});
  w.q('[data-ap-reset="fontScale"]').click(); await w.tick(); await w.tick();
  assert.deepEqual(w.c.getOverrides(), {lineScale: 110});
  assert.ok(w.calls.some(([k, s]) => k === 'focus' && s.includes('[data-ap-range="fontScale"]')), 'focus is handed back');
  assert.equal(w.q('[data-ap-range="fontScale"]').value, '100', 'the slider is in step again');
  assert.equal(w.q('[data-ap-reset="fontScale"]').disabled, true, 'nothing left to reset');
  assert.equal(w.q('[data-ap-reset="lineScale"]').disabled, false);
});

test('switches and the contrast choice save at once; unticking a switch removes the value', async () => {
  const w = wire(), sw = w.q('[data-ap-switch="reduceMotion"]');
  sw.checked = true; sw.dispatch('change'); await w.tick();
  assert.equal(w.c.getOverrides().reduceMotion, true);
  sw.checked = false; sw.dispatch('change'); await w.tick();
  assert.equal('reduceMotion' in w.c.getOverrides(), false);
  const choice = w.q('[data-ap-choice="contrastBoost"][value="enhanced"]'); choice.value = 'enhanced'; choice.dispatch('change'); await w.tick();
  assert.equal(w.c.getOverrides().contrastBoost, 'enhanced');
});

test('tabs, footer buttons, chat, looks and size are handed to the window; unbinding stops listening', () => {
  const w = wire();
  w.q('[data-ap-tab="colours"]').click(); w.q('[data-ap-reset-all]').click(); w.q('[data-ap-copy]').click(); w.q('[data-ap-paste]').click(); w.q('[data-ap-done]').click(); w.q('[data-ap-help]').click();
  const chat = w.q('[data-ap-chat]'); chat.checked = true; chat.dispatch('change');
  const look = w.q('[data-ap-look="ashen-gate-battle-sim"]'); look.checked = true; look.dispatch('change');
  const size = w.q('[data-ap-size]'); size.dispatch('change');
  assert.deepEqual(w.calls.map(c => c[0]), ['tab', 'resetAll', 'copy', 'paste', 'done', 'help', 'chat', 'look', 'size']);
  assert.deepEqual(w.calls.find(c => c[0] === 'look'), ['look', 'ashen-gate-battle-sim', true]);
  w.unbind(); w.calls.length = 0; w.q('[data-ap-done]').click(); assert.equal(w.calls.length, 0);
});

test('world mode: a slider does not broadcast while it moves, saves when released, and a non-GM write is refused and announced', async () => {
  const gm = wire({mode: 'world', isGM: true}), r = gm.q('[data-ap-range="fontScale"]');
  r.value = '130'; r.dispatch('input'); await gm.tick();
  assert.deepEqual(gm.c.getWorldOverrides(), {}, 'no preview for everyone');
  r.dispatch('change'); await gm.tick();
  assert.deepEqual(gm.c.getWorldOverrides(), {fontScale: 130}); assert.deepEqual(gm.c.getOverrides(), {}, 'it is the world\'s value, not the GM\'s own');
  const player = wire({mode: 'world', isGM: false}); const pr = player.q('[data-ap-range="fontScale"]');
  pr.value = '130'; pr.dispatch('change'); await player.tick(); await player.tick();
  assert.deepEqual(player.c.getWorldOverrides(), {}); assert.ok(player.calls.some(([k, t]) => k === 'announce' && /Only GMs/.test(t)), 'the refusal is said, not swallowed');
});

test('refreshInPlace updates values, resets, notes and readouts without touching the box being typed in', async () => {
  const w = wire(); await w.c.setOverrides({fontScale: 140, surfaceShift: 20});
  const n = w.q('[data-ap-number="fontScale"]'); n.value = '7'; w.doc.activeElement = n;
  refreshInPlace(w.root, {controller: w.c, mode: 'personal', tab: 'type'});
  assert.equal(n.value, '7', 'the focused box is left alone'); assert.equal(w.q('[data-ap-range="fontScale"]').value, '140');
  assert.equal(w.q('[data-ap-reset="fontScale"]').disabled, false); assert.equal(w.q('[data-ap-reset-all]').disabled, false);
  assert.ok(w.q('[data-ap-report]').innerHTML.includes('Text on background'));
  refreshInPlace(w.root, {controller: w.c, mode: 'personal', tab: 'colours'}); // rows of another tab are simply absent here
  assert.doesNotThrow(() => refreshInPlace(null, {controller: w.c, tab: 'type'}));
  await w.c.resetOverrides(); w.doc.activeElement = null;
  refreshInPlace(w.root, {controller: w.c, mode: 'personal', tab: 'type'});
  assert.equal(w.q('[data-ap-number="fontScale"]').value, '100'); assert.equal(w.q('[data-ap-reset-all]').disabled, true);
});

test('copyText: the clipboard API, the fallback, and a quiet false', async () => {
  let got; assert.equal(await copyText('hello', {nav: {clipboard: {writeText: async t => { got = t; }}}}), true); assert.equal(got, 'hello');
  assert.equal(await copyText('x', {nav: {clipboard: {writeText: async () => { throw new Error('denied'); }}}, doc: {createElement: () => ({setAttribute() {}, style: {}, select() {}, remove() {}}), body: {appendChild() {}}, execCommand: () => true}}), true, 'falls back');
  assert.equal(await copyText('x', {nav: {}, doc: null}), false);
});

// ---- markup and wiring contract (source checks, like the rest of the Manager suite) ----
test('template: kit components, a labelled control per row, icon buttons named, one primary, no Save or Cancel', () => {
  const t = read('../templates/my-appearance.hbs');
  assert.match(t, /<nav class="ag-tabs" role="tablist" aria-label="Appearance sections">/);
  assert.match(t, /role="tab"[^>]*aria-controls="agm-ap-panel"[^>]*data-ap-tab="\{\{id\}\}"/);
  assert.match(t, /role="tabpanel" aria-labelledby="agm-ap-tab-\{\{tab\}\}"/);
  assert.match(t, /<label for="agm-ap-range-\{\{id\}\}">\{\{label\}\}<\/label>/);
  assert.match(t, /type="range" id="agm-ap-range-\{\{id\}\}"[^>]*aria-describedby="agm-ap-hint-\{\{id\}\}"/);
  const numberInput = t.match(/<input type="number"[^>]*>/)[0];
  assert.match(numberInput, /aria-label="\{\{label\}\} value"/); assert.match(numberInput, /inputmode="decimal"/); assert.match(numberInput, /min="\{\{min\}\}" max="\{\{max\}\}" step="\{\{step\}\}"/);
  for (const m of t.matchAll(/<button type="button" class="ag-btn ag-btn--icon[^>]*>/g)) { assert.match(m[0], /aria-label=/); assert.match(m[0], /data-tooltip=/); }
  assert.ok((t.match(/ag-btn--icon/g) ?? []).length >= 3, 'a reset arrow on range, choice and switch rows');
  assert.equal((t.match(/<button[^>]*ag-btn--primary/g) ?? []).length, 1, 'one primary button: Done (the preview strip shows a sample, inert)'); assert.match(t, /data-ap-done>Done<\/button>/);
  assert.doesNotMatch(t, /Save My Appearance|data-ag-my-save|data-ag-my-cancel|<button[^>]*>Cancel/);
  assert.match(t, /Applies now/); assert.match(t, /Applies to everyone now/);
  assert.match(t, /Copy preset/); assert.match(t, /Paste preset…/); assert.match(t, /Reset all…/);
  assert.match(t, /<div class="agm-ap-preview__body" inert>/, 'the preview strip is not focusable');
  assert.match(t, /data-ap-scroll/);
  assert.doesNotMatch(t, /<(div|span|li)[^>]*\sdata-(ap|ag)-(action|reset|tab)\b/, 'everything clickable is a button');
  assert.match(t, /ag-badge ag-badge--accent/); assert.match(t, /\{\{\{reportHtml\}\}\}/);
  assert.match(t, /ag-field__hint agm-ap-limit/, 'the limit reason sits under its own slider');
  for (const label of ['Skin', 'Colours']) assert.ok(AP_TABS.some(x => x.label === label));
});

test('window class: applies now, scrollable pane, scroll and focus kept across a render, subscribes in place, GM-only world mode, no guard or Save', () => {
  const m = read('../scripts/main.js');
  const cls = m.slice(m.indexOf('class AshenGateMyAppearance'), m.indexOf('After documents are written'));
  assert.match(cls, /scrollable:\['\[data-ap-scroll\]'\]/);
  assert.match(cls, /scroll:root\?\.querySelector\?\.\('\[data-ap-scroll\]'\)\?\.scrollTop\?\?0/); assert.match(cls, /pane\.scrollTop=keep\.scroll/);
  assert.match(cls, /focusSelector\(root\?\.ownerDocument\?\.activeElement,root\)/); assert.match(cls, /restoreFocus\(root,keep\.focus\)/);
  assert.match(cls, /this\.unbind=bindAppearance\(this\.element,this\.#handlers\(\)\)/);
  assert.match(cls, /this\.unsubscribe=appearanceController\.subscribe\(\(\)=>this\.#refresh\(\)\)/);
  assert.match(cls, /this\.unbind\?\.\(\);this\.unsubscribe\?\.\(\)/, 'listeners are released on close');
  assert.match(cls, /const world=options\.mode==='world'&&Boolean\(game\.user\?\.isGM\)/, 'a player can never open the world window');
  assert.doesNotMatch(cls, /guardDirty|this\.guard|Save My Appearance|this\.selection|this\.sizeSelection/);
  assert.match(cls, /confirmDanger\(/); assert.match(cls, /yes:world\?'Reset default look':'Reset all settings'/);
  assert.match(cls, /formDialog\('Paste preset'/); assert.match(cls, /appearanceController\.importPreset\(r\.preset\)/);
  assert.match(cls, /copyText\(appearanceController\.exportPreset\(\)\)/);
  const main = m;
  assert.match(main, /case "appearance-world-defaults": \{\s*if\(!game\.user\?\.isGM\)break;/); assert.match(main, /case "appearance-world-defaults-clear": \{\s*if\(!game\.user\?\.isGM\)break;/);
  const hbs = read('../templates/manager.hbs');
  assert.match(hbs, /data-ag-action="appearance-world-defaults"[^>]*>Set default look…<\/button>/); assert.match(hbs, /Clear default look…/);
  assert.match(hbs, /not with Save Changes/, 'GM Setup says these save as you set them');
});

test('public API: the personal-appearance additions are exposed, and the world ones are the GM-checked controller functions', () => {
  const m = read('../scripts/main.js');
  for (const name of ['listSliders', 'getOverrides', 'setOverride', 'setOverrides', 'resetOverride', 'resetOverrides', 'getAdjustments', 'exportPreset', 'importPreset', 'getWorldOverrides', 'setWorldOverrides', 'resetWorldOverrides'])
    assert.match(m, new RegExp(`${name}:[^\\n]*appearanceController\\.${name}\\(`), name);
});

test('styles: tokens only, container query for the narrow stack, targets and focus come from the kit', () => {
  const css = read('../styles/manager.css');
  const ap = css.split('\n').filter(l => /agm-ap/.test(l)).join('\n');
  assert.doesNotMatch(ap, /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\d+px/, 'no colour literals or raw px');
  assert.match(ap, /@container ag-window \(max-width:40rem\)\{\.agm-ap-grid\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.doesNotMatch(ap, /@media/);
});
