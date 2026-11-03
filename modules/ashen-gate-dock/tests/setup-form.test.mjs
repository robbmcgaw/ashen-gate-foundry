// The Setup form: one draft over two sub-tabs, Save Changes / Cancel, the unsaved guard, scroll and focus kept. Mocked DOM; logic, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {registerDockSettings} from '../scripts/settings.js';
import {createDockState} from '../scripts/state.js';
import {ashenSource} from '../scripts/presets/ashen-source.js';
import {createSetupForm} from '../scripts/setup-form.js';
import {createSetupShell, getSetupWindowClass} from '../scripts/setup-window.js';
import * as L from '../scripts/gm-dock-layout.js';
import {previewHtml} from '../scripts/maintenance.js';
import {makeGame, settle} from './helpers.mjs';

function env({isGM = true, rows = [], askDiscard} = {}) {
  const storage = fakeStorage(); const game = makeGame({isGM, userId: 'g1', rows, storage});
  registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage});
  const doc = new FakeDocument(); doc.querySelectorAll = s => s.includes('#sidebar-tabs') ? [] : doc.body.querySelectorAll(s);
  L.setEntrySource(() => L.CORE_GM_ENTRIES);
  const notes = [];
  const form = createSetupForm(doc, {game, state, fromUuid: async () => null, notify: m => notes.push(m), askDiscard});
  doc.body.append(form.root);
  return {game, state, doc, form, notes, root: form.root};
}
const key = (e, k) => e.root.querySelector(`[data-agm-setup-key="${k}"]`);
const tick = async (el, props = {}) => { Object.assign(el, props); el.dispatch('change'); el.dispatch('input'); };
const act = (e, a) => e.root.querySelector(`[data-agm-setup-act="${a}"]`);
const status = e => e.root.querySelector('[data-agm-setup-status]').textContent;

test('two sub-tabs, Player Dock first; the footer has Cancel on the left and the one primary Save Changes', () => {
  const e = env();
  const tabs = e.root.querySelectorAll('[role="tab"]');
  assert.deepEqual(tabs.map(t => t.textContent), ['Player Dock', 'GM Dock']);
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true'); assert.equal(tabs[0].getAttribute('tabindex'), '0'); assert.equal(tabs[1].getAttribute('tabindex'), '-1');
  assert.equal(e.root.querySelector('[data-agm-panel="player"]').hidden, false); assert.equal(e.root.querySelector('[data-agm-panel="gm"]').hidden, true);
  const footer = e.root.querySelector('footer'); assert.deepEqual(footer.children.map(c => c.textContent || c.getAttribute('data-agm-setup-status')), ['Cancel', '', 'Save Changes']);
  assert.equal(e.root.querySelectorAll('.ag-btn--primary').length, 1);
});

test('every control shows what is saved, with scope badges', () => {
  const e = env({rows: [{key: 'ashen-gate-dock.playerDock', value: true}, {key: 'ashen-gate-dock.playerDockCorner', value: 'bottom-right'}, {key: 'ashen-gate-dock.autoCollapseSeconds', value: 30}]});
  assert.equal(key(e, 'playerDock').checked, true); assert.equal(key(e, 'hideLaunchersWithDock').checked, true); assert.equal(key(e, 'hidePlayersList').checked, false);
  assert.equal(key(e, 'autoCollapseSeconds').value, '30');
  assert.equal(e.root.querySelectorAll('[data-agm-setup-corner="playerDockCorner"]').find(r => r.checked).getAttribute('value'), 'bottom-right');
  assert.deepEqual(e.root.querySelectorAll('.ag-badge').map(b => b.textContent), ['Everyone (world)', 'Everyone (world)', 'Everyone (world)', 'This device', 'Follows you']);
});

test('switching sub-tabs loses nothing: the draft is one, and nothing is saved until Save Changes', async () => {
  const e = env();
  await tick(key(e, 'playerDock'), {checked: true});
  assert.equal(status(e), 'Unsaved changes');
  e.form.show('gm'); assert.equal(e.root.querySelector('[data-agm-panel="player"]').hidden, true);
  await tick(key(e, 'gmDock'), {checked: false});
  e.form.show('player'); assert.equal(key(e, 'playerDock').checked, true);
  assert.deepEqual(e.game.calls, [], 'nothing written yet');
  assert.equal(await e.form.save(), true);
  assert.deepEqual(e.game.calls.map(c => [c[1], c[2]]).sort(), [['gmDock', false], ['playerDock', true]], 'only what changed is written');
  assert.equal(status(e), ''); assert.deepEqual(e.notes, ['Dock settings saved.']);
});

test('the keyboard moves between tabs and the tab row is a roving tablist', () => {
  const e = env(); const [a, b] = e.root.querySelectorAll('[role="tab"]');
  a.dispatch('keydown', {key: 'ArrowRight'}); assert.equal(e.form.tab(), 'gm'); assert.equal(b.getAttribute('aria-selected'), 'true');
  b.dispatch('keydown', {key: 'Home'}); assert.equal(e.form.tab(), 'player'); b.dispatch('keydown', {key: 'End'}); assert.equal(e.form.tab(), 'gm');
});

test('Cancel puts every control back to what is saved and clears the guard', async () => {
  const e = env({askDiscard: async () => true});
  await tick(key(e, 'hidePlayersList'), {checked: true}); await tick(key(e, 'autoCollapseSeconds'), {value: '99'});
  e.root.querySelectorAll('[data-agm-setup-corner="playerDockCorner"]').find(r => r.getAttribute('value') === 'top-right').checked = true;
  act(e, 'cancel').click(); await settle();
  assert.equal(key(e, 'hidePlayersList').checked, false); assert.equal(key(e, 'autoCollapseSeconds').value, '8'); assert.equal(status(e), '');
  assert.deepEqual(e.game.calls, []);
});

test('Cancel with unsaved changes asks first; keeping the edits leaves them', async () => {
  let asked = 0;
  const e = env({askDiscard: async () => { asked++; return false; }});
  await tick(key(e, 'hidePlayersList'), {checked: true}); act(e, 'cancel').click(); await settle();
  assert.equal(asked, 1); assert.equal(key(e, 'hidePlayersList').checked, true); assert.equal(await e.form.confirmLeave(), false);
});

test('an invalid auto-collapse value is refused with a plain message and nothing is written; a large one is clamped', async () => {
  const e = env();
  await tick(key(e, 'autoCollapseSeconds'), {value: '-3'}); assert.equal(await e.form.save(), false);
  assert.match(e.root.querySelector('[data-agm-setup-message]').textContent, /0 or more/); assert.deepEqual(e.game.calls, []);
  await tick(key(e, 'autoCollapseSeconds'), {value: '9999'}); assert.equal(await e.form.save(), true);
  assert.equal(e.game.settings.get('ashen-gate-dock', 'autoCollapseSeconds'), 600);
});

test('sidebar tabs: the presets and the checklist write the same policy the old setup did; Chat is locked on', async () => {
  const e = env();
  const chat = e.root.querySelector('[data-agm-setup-tab="chat"]'); assert.equal(chat.disabled, true); assert.equal(chat.checked, true);
  e.root.querySelector('[data-agm-tab-preset="chat"]').click(); await settle();
  assert.match(e.root.querySelector('[data-agm-tab-summary]').textContent, /Chat only/);
  assert.equal(await e.form.save(), true);
  const stored = JSON.parse(e.game.settings.get('ashen-gate-dock', 'playerSidebarTabs')); assert.equal(stored.others, 'hide'); assert.ok(stored.hide.includes('journal') && !stored.hide.includes('chat'));
  e.root.querySelector('[data-agm-tab-preset="everything"]').click(); await settle();
  const journal = e.root.querySelector('[data-agm-setup-tab="journal"]'); assert.equal(journal.checked, true);
  await tick(journal, {checked: false}); assert.match(e.root.querySelector('[data-agm-tab-summary]').textContent, /Players keep \d+ of/);
  await e.form.save();
  const next = JSON.parse(e.game.settings.get('ashen-gate-dock', 'playerSidebarTabs')); assert.deepEqual(next.hide, ['journal']); assert.equal(next.others, 'keep');
});

test('Customize is inside the GM Dock tab (not a dialog); a change there makes the form dirty and Save Changes writes the layout', async () => {
  const e = env();
  const host = e.root.querySelector('[data-agm-customize-host]'); assert.ok(host.querySelector('[data-agm-cust]'));
  e.form.show('gm');
  e.root.querySelector('[data-agm-cust-show="combat"]').checked = false; e.root.querySelector('[data-agm-cust-show="combat"]').dispatch('change');
  assert.equal(status(e), 'Unsaved changes');
  assert.equal(await e.form.save(), true);
  const stored = JSON.parse(e.game.settings.get('ashen-gate-dock', 'gmDockLayout')); assert.equal(stored.items.find(i => i.id === 'combat').hidden, true);
  assert.equal(e.root.querySelector('[data-agm-cust-field="corner"]'), null, 'the corner lives in the Dock group, once');
});

test('a player cannot save: the write is refused by the settings controller, not by the form', async () => {
  const e = env({isGM: false});
  await tick(key(e, 'playerDock'), {checked: true});
  assert.equal(await e.form.save(), false);
  assert.match(e.root.querySelector('[data-agm-setup-message]').textContent, /Only GMs/); assert.deepEqual(e.game.calls, []);
});

test('scroll and focus: switching tabs restores each tab\'s scroll; detach then attach keeps the draft, the scroll position and the focused control', async () => {
  const e = env(); const panels = e.root.querySelector('[data-agm-setup-panels]');
  panels.scrollTop = 120; e.form.show('gm'); assert.equal(panels.scrollTop, 0); panels.scrollTop = 40; e.form.show('player'); assert.equal(panels.scrollTop, 120); e.form.show('gm'); assert.equal(panels.scrollTop, 40);
  e.form.show('player'); const box = key(e, 'hidePlayersList'); await tick(box, {checked: true}); box.focus();
  const host = e.doc.createElement('div'); e.doc.body.append(host);
  panels.scrollTop = 77; e.form.detach(); assert.equal(e.doc.body.contains(e.root), false); panels.scrollTop = 0;
  e.form.attach(host);
  assert.equal(panels.scrollTop, 77); assert.equal(e.doc.activeElement, box); assert.equal(key(e, 'hidePlayersList').checked, true); assert.equal(status(e), 'Unsaved changes');
});

test('the window shell: kit header "Ashen Gate | Dock" with version, Help and Maintenance…; a standby banner when General Manager is too old', () => {
  const e = env(); const doc = e.doc; let helped = 0, maint = 0;
  const shell = createSetupShell(doc, {game: e.game, state: e.state, fromUuid: async () => null, notify() {}, onHelp: () => helped++, onMaintenance: () => maint++, banner: 'Update General Manager to use the Dock.'});
  const header = shell.root.querySelector('header'); assert.match(header.querySelector('h1').children[0].textContent, /Ashen Gate/); assert.ok(header.querySelector('.ag-version').textContent.startsWith('v0.'));
  header.querySelector('[data-agm-act="help"]').click(); header.querySelector('[data-agm-act="maintenance"]').click(); assert.deepEqual([helped, maint], [1, 1]);
  assert.match(shell.root.querySelector('[data-agm-banner]').querySelector('span').textContent, /Update General Manager/);
  assert.equal(header.querySelectorAll('button').length, 2, 'at most one control besides Help');
});

test('the window class needs Foundry\'s ApplicationV2 and asks before closing with unsaved changes', async () => {
  assert.equal(getSetupWindowClass({}), null);
  class Base { constructor(o) { this.options = o; } async close() { this.closed = true; return this; } }
  const Win = getSetupWindowClass({ApplicationV2: Base});
  const e = env(); const w = new Win({deps: {game: e.game, state: e.state, doc: e.doc, notify() {}}}); const el = await w._renderHTML();
  assert.ok(el.querySelector('[data-agm-setup]')); await tick(el.querySelector('[data-agm-setup-key="playerDock"]'), {checked: true});
  w.form.confirmLeave = async () => false; assert.equal(await w.close(), w); assert.equal(w.closed, undefined);
});

test('Maintenance preview speaks in plain words and shows what will happen', () => {
  const html = previewHtml([{key: 'playerDock', scope: 'world', from: true, to: true, action: 'copy'}, {key: 'hidePlayersList', scope: 'world', from: null, to: null, action: 'skip-unset'}]);
  assert.match(html, /Show the player dock/); assert.match(html, /Will be copied/); assert.match(html, /1 setting from General Manager can still be copied/); assert.doesNotMatch(html, /playerDock|skip-unset/);
});
