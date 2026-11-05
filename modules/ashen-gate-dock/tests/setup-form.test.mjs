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
  const badges = e.root.querySelectorAll('.ag-badge').map(b => b.textContent);
  for (const b of ['Everyone (world)', 'This device', 'Follows you', 'Applies now']) assert.ok(badges.includes(b), b);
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

test('the window shell: kit header "Ashen Gate | Dock" with version and Help only; Maintenance… is a section of the GM Dock tab; a standby banner when General Manager is too old', () => {
  const e = env(); const doc = e.doc; let helped = 0, maint = 0;
  const shell = createSetupShell(doc, {game: e.game, state: e.state, fromUuid: async () => null, notify() {}, onHelp: () => helped++, onMaintenance: () => maint++, banner: 'Update General Manager to use the Dock.'});
  const header = shell.root.querySelector('header'); assert.match(header.querySelector('h1').children[0].textContent, /Ashen Gate/); assert.ok(header.querySelector('.ag-version').textContent.startsWith('v0.'));
  header.querySelector('[data-agm-act="help"]').click(); assert.equal(header.querySelector('[data-agm-act="maintenance"]'), null);
  const gmPanel = shell.root.querySelector('[data-agm-panel="gm"]'); gmPanel.querySelector('[data-agm-setup-act="maintenance"]').click(); assert.deepEqual([helped, maint], [1, 1]);
  const bare = createSetupForm(doc, {game: e.game, state: e.state, fromUuid: async () => null, notify() {}});
  assert.equal(bare.root.querySelector('[data-agm-setup-act="maintenance"]'), null, 'a host that mounts the form without onMaintenance gets no button');
  assert.match(shell.root.querySelector('[data-agm-banner]').querySelector('span').textContent, /Update General Manager/);
  assert.equal(header.querySelectorAll('button').length, 1, 'Help is the only header control');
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

// ---- Dock 0.2.0: the matrix, the separate switches, the GM profile
const D = 'ashen-gate-dock';
const gmRow = (key, value) => ({key: `${D}.${key}`, value, user: 'g1'});
const tools = j => JSON.stringify({v: 1, groups: j});
const panel = (e, name) => e.root.querySelector(`[data-agm-panel="${name}"]`);
const inPanel = (e, name, sel) => panel(e, name).querySelector(sel);
const shownTool = (e, profileTab, id) => inPanel(e, profileTab, `[data-agm-matrix-tool="${id}"]`);

test('Region Controls and Journal Note controls are two separate switches in each profile, and a world with the old single switch shows both on', () => {
  const e = env({rows: [{key: 'ashen-gate-manager.hidePlayerSceneTools', value: true}]});
  assert.equal(key(e, 'hideRegionControls').checked, true); assert.equal(key(e, 'hideNoteControls').checked, true);
  assert.ok(key(e, 'gmHideRegionControls') && key(e, 'gmHideNoteControls'), 'the GM profile has its own pair'); assert.equal(key(e, 'gmHideRegionControls').checked, false);
});

test('each Interface switch saves on its own: Region only, Note only, and the old key is left alone', async () => {
  const e = env();
  await tick(key(e, 'hideRegionControls'), {checked: true}); await e.form.save();
  assert.deepEqual(e.game.calls.map(c => [c[1], c[2]]), [['hideRegionControls', true]]);
  assert.equal(e.game.world.some(r => r.key === 'ashen-gate-dock.hidePlayerSceneTools'), false, 'the old key is never written');
  e.game.calls.length = 0; await tick(key(e, 'hideRegionControls'), {checked: false}); await tick(key(e, 'hideNoteControls'), {checked: true}); await e.form.save();
  assert.deepEqual(e.game.calls.map(c => [c[1], c[2]]).sort(), [['hideNoteControls', true], ['hideRegionControls', false]]);
});

test('every Interface toggle is there for both profiles and saves to the right key', async () => {
  const e = env();
  for (const k of ['hidePlayersList', 'collapsePlayerSidebar', 'gmHidePlayersList', 'gmCollapseSidebar', 'pullSceneNavigationLeft', 'gmPullSceneNavigationLeft', 'dockSceneControls', 'gmDockSceneControls']) await tick(key(e, k), {checked: true});
  await tick(key(e, 'gmAutoCollapseSeconds'), {value: '20'}); await tick(key(e, 'autoCollapseSeconds'), {value: '0'});
  assert.equal(await e.form.save(), true);
  const got = Object.fromEntries(e.game.calls.map(c => [c[1], c[2]]));
  assert.deepEqual(got, {hidePlayersList: true, collapsePlayerSidebar: true, gmHidePlayersList: true, gmCollapseSidebar: true, pullSceneNavigationLeft: true, gmPullSceneNavigationLeft: true, dockSceneControls: true, gmDockSceneControls: true, gmAutoCollapseSeconds: 20, autoCollapseSeconds: 0});
});

test('Scene tools: a tool toggle and a group toggle save as deviations into that profile\'s policy only', async () => {
  const e = env();
  await tick(shownTool(e, 'player', 'tokens.target'), {checked: false}); await tick(inPanel(e, 'player', '[data-agm-matrix-show="drawings"]'), {checked: false});
  await tick(shownTool(e, 'gm', 'walls.wall'), {checked: false});
  assert.match(inPanel(e, 'player', '[data-agm-matrix-summary]').textContent, /2 hidden/);
  assert.equal(await e.form.save(), true);
  assert.deepEqual(JSON.parse(e.game.settings.get(D, 'playerTools')), {v: 1, groups: {tokens: {tools: {target: false}}, drawings: {show: false}}});
  assert.deepEqual(JSON.parse(e.game.settings.get(D, 'gmTools')), {v: 1, groups: {walls: {tools: {wall: false}}}});
});

test('Scene tools: "New tools added later: Hide", the Token tools only preset (which also sets the Region and Note switches), and Show everything', async () => {
  const e = env();
  assert.equal(inPanel(e, 'player', '[data-agm-matrix-group="walls"]'), null, 'players are not offered GM-only groups');
  assert.match(inPanel(e, 'player', '[data-agm-matrix-unavailable]').textContent, /GMs only.*Tiles.*Walls.*Lighting/s, 'the player matrix says which groups Foundry keeps from players');
  inPanel(e, 'player', '[data-agm-matrix-preset="tokens"]').click();
  assert.equal(key(e, 'hideRegionControls').checked, true); assert.equal(key(e, 'hideNoteControls').checked, true);
  assert.equal(await e.form.save(), true);
  const p = JSON.parse(e.game.settings.get(D, 'playerTools'));
  assert.deepEqual(p.groups.tokens, {tools: {select: true, target: true, ruler: true}, others: 'hide'}); assert.equal(p.groups.drawings.show, false); assert.ok(!p.groups.regions && !p.groups.notes);
  inPanel(e, 'player', '[data-agm-matrix-preset="everything"]').click();
  assert.equal(key(e, 'hideRegionControls').checked, false); assert.equal(await e.form.save(), true);
  assert.equal(e.game.settings.get(D, 'playerTools'), ''); assert.equal(e.game.settings.get(D, 'hideRegionControls'), false);
});

test('Regions and Notes folds show only tools; their group is the Interface switch (one state, not two)', () => {
  const e = env();
  const fold = inPanel(e, 'player', '[data-agm-matrix-group="regions"]');
  assert.equal(fold.querySelector('[data-agm-matrix-show]'), null); assert.ok(fold.querySelector('[data-agm-matrix-tool="regions.rectangle"]'));
});

test('lockout guards in the form: a GM cannot switch off Tokens, Select, Chat or Settings; the controls are disabled and say so', () => {
  const e = env({isGM: true});
    assert.equal(inPanel(e, 'gm', `[data-agm-matrix-show="tokens"]`).disabled, true); assert.equal(inPanel(e, 'gm', `[data-agm-matrix-tool="tokens.select"]`).disabled, true);
  assert.equal(inPanel(e, 'gm', `[data-agm-matrix-tool="tokens.target"]`).disabled, false);
  const tabs = e.root.querySelectorAll('[data-agm-setup-tab][data-agm-profile="gm"]').filter(i => i.disabled).map(i => i.getAttribute('data-agm-setup-tab')).sort(); assert.deepEqual(tabs, ['chat', 'settings']);
  const playerTabs = e.root.querySelectorAll('[data-agm-setup-tab][data-agm-profile="player"]').filter(i => i.disabled).map(i => i.getAttribute('data-agm-setup-tab')); assert.deepEqual(playerTabs, ['chat']);
});

test('GM tab sidebar tabs: Keep Chat only still keeps Settings, and saves to the GM key', async () => {
  const e = env({isGM: true});
  e.root.querySelector('[data-agm-tab-preset="chat"][data-agm-profile="gm"]').click();
  assert.equal(await e.form.save(), true);
  const stored = JSON.parse(e.game.settings.get(D, 'gmSidebarTabs')); assert.ok(!stored.hide.includes('settings') && !stored.hide.includes('chat')); assert.ok(stored.hide.includes('journal'));
  assert.equal(e.game.settings.get(D, 'playerSidebarTabs'), '', 'the players\' checklist is untouched');
});

test('a draft that would take the Tokens tools away from docked scene controls is refused with a plain message', async () => {
  const e = env();
  await tick(key(e, 'dockSceneControls'), {checked: true});
  for (const t of ['select', 'target', 'ruler']) await tick(shownTool(e, 'player', `tokens.${t}`), {checked: false});
  assert.equal(await e.form.save(), false); assert.match(e.root.querySelector('[data-agm-setup-message]').textContent, /Tokens group with at least one tool/); assert.deepEqual(e.game.calls, []);
  await tick(shownTool(e, 'player', 'tokens.select'), {checked: true}); assert.equal(await e.form.save(), true);
});

test('safe mode shows a note on the GM tab, and the saved policy still loads into the matrix', async () => {
  const storage = fakeStorage(); storage.setItem('ashen-gate-dock.safe', '1');
  const game = makeGame({isGM: true, userId: 'g1', rows: [gmRow('gmTools', tools({tiles: {show: false}}))], storage}); registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage}); const doc = new FakeDocument(); doc.querySelectorAll = s => s.includes('#sidebar-tabs') ? [] : doc.body.querySelectorAll(s);
  const form = createSetupForm(doc, {game, state, fromUuid: async () => null, askDiscard: async () => true}); doc.body.append(form.root);
  assert.ok(form.root.querySelector('[data-agm-safe-note]'));
  const tile = form.root.querySelector('[data-agm-panel="gm"]').querySelector('[data-agm-matrix-show="tiles"]'); assert.equal(tile.checked, false, 'the form edits what is saved; safe mode only stops it hiding anything in this browser');
});

test('the reset-position button is on the GM Dock tab, applies at once, and says what happened', () => {
  let calls = 0; const storage = fakeStorage(); const game = makeGame({isGM: true, userId: 'g1', storage}); registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage}); const doc = new FakeDocument(); doc.querySelectorAll = s => s.includes('#sidebar-tabs') ? [] : doc.body.querySelectorAll(s);
  const form = createSetupForm(doc, {game, state, fromUuid: async () => null, resetPosition: () => { calls++; return true; }}); doc.body.append(form.root);
  form.root.querySelector('[data-agm-setup-act="reset-position"]').click(); assert.equal(calls, 1); assert.match(form.root.querySelector('[data-agm-position-note]').textContent, /back at its corner/);
  assert.equal(form.isDirty(), false, 'an applies-now action is not part of the draft');
});

test('hosted use: hideTabs leaves out the tab row, the host drives show(), and the draft survives detach and attach', async () => {
  const storage = fakeStorage(); const game = makeGame({isGM: true, userId: 'g1', storage}); registerDockSettings({game});
  const state = createDockState({game, source: ashenSource, storage}); const doc = new FakeDocument(); doc.querySelectorAll = s => s.includes('#sidebar-tabs') ? [] : doc.body.querySelectorAll(s);
  const form = createSetupForm(doc, {game, state, fromUuid: async () => null, hideTabs: true, tab: 'gm'});
  const host = doc.createElement('div'); doc.body.append(host); host.append(form.root);
  assert.equal(form.root.querySelector('[role="tablist"]'), null); assert.equal(form.root.querySelector('[data-agm-panel="gm"]').hidden, false);
  form.show('player'); assert.equal(form.root.querySelector('[data-agm-panel="player"]').hidden, false);
  const box = form.root.querySelector('[data-agm-setup-key="hidePlayersList"]'); box.checked = true; box.dispatch('change'); box.focus();
  const panels = form.root.querySelector('[data-agm-setup-panels]'); panels.scrollTop = 90;
  form.detach(); const next = doc.createElement('div'); doc.body.append(next); panels.scrollTop = 0; form.attach(next);
  assert.equal(panels.scrollTop, 90); assert.equal(doc.activeElement, box); assert.equal(box.checked, true); assert.equal(form.isDirty(), true);
  let asked = 0; assert.equal(await form.confirmLeave().then(v => { asked++; return v; }), false, 'dirty: leaving asks first (no dialog available here, so it stays)'); assert.equal(asked, 1);
});

test('confirmLeave: keeping the edits leaves them; discarding drops the draft (controls back to what is saved) and a clean form leaves without asking', async () => {
  let asked = 0, answer = false;
  const e = env({askDiscard: async () => { asked++; return answer; }});
  assert.equal(await e.form.confirmLeave(), true); assert.equal(asked, 0, 'clean: no question');
  await tick(key(e, 'hidePlayersList'), {checked: true});
  assert.equal(await e.form.confirmLeave(), false); assert.equal(asked, 1); assert.equal(key(e, 'hidePlayersList').checked, true); assert.equal(e.form.isDirty(), true);
  answer = true; assert.equal(await e.form.confirmLeave(), true);
  assert.equal(key(e, 'hidePlayersList').checked, false); assert.equal(e.form.isDirty(), false); assert.deepEqual(e.game.calls, [], 'nothing was written');
});
