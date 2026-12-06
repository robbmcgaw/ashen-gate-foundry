// 0.109.0: General Manager hands the docks and the player-screen chrome to the Dock module when it is on, and works exactly as before when it is not.
// Mocked Foundry and DOM: proves the logic, the markup and the wiring, not the live V14 layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FakeDocument, fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';
import {dockOwnsChrome, dockApi, openDockSettings, DOCK_MODULE_ID, DOCK_CONTRACT} from '../scripts/dock-handoff.js';
import {withDock, withoutDock} from './helpers-dock.mjs';
import {readGmSetupForm, saveGmSetup} from '../scripts/gm-setup.js';
import {PLAYER_SCREEN_FLAGS, registerAppearanceSettings, createAppearanceController} from '../scripts/appearance.js';
import {registerGmDockSettings} from '../scripts/gm-dock.js';
import {applyPlayerDock} from '../scripts/player-dock.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const dock = (over = {}) => ({active: true, flags: {'ashen-gate-dock': {provides: ['ag-dock/1']}}, ...over});
const game = mods => ({modules: new Map(Object.entries(mods))});

test('the hand-off rule: the Dock must be installed, enabled and declare ag-dock/1; anything unreadable counts as "not the Dock\'s"', () => {
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock()})), true);
  assert.equal(dockOwnsChrome(game({})), false, 'not installed');
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock({active: false})})), false, 'installed but off');
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock({flags: {}})})), false, 'no declaration');
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock({flags: undefined})})), false, 'manifest flags unreadable');
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock({flags: {'ashen-gate-dock': {provides: ['ag-dock/9']}}})})), false, 'a different contract');
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: dock({flags: {'ashen-gate-dock': {provides: 'ag-dock/1'}}})})), false, 'wrong shape');
  assert.equal(dockOwnsChrome(null), false); assert.equal(dockOwnsChrome({modules: {get() { throw new Error('x'); }}}), false);
});

test('the Dock\'s api is used only when it speaks ag-dock/1, and open() is just forwarded (the Dock refuses a player)', async () => {
  const calls = [];
  const g = game({[DOCK_MODULE_ID]: dock({api: {contract: DOCK_CONTRACT, open: async o => { calls.push(o); }}})});
  assert.ok(dockApi(g)); assert.equal(await openDockSettings(g), true); assert.equal(await openDockSettings(g, {tab: 'gm'}), true);
  assert.deepEqual(calls, [undefined, {tab: 'gm'}]);
  assert.equal(dockApi(game({[DOCK_MODULE_ID]: dock({api: {contract: 'other', open() {}}})})), null);
  assert.equal(await openDockSettings(game({})), false); assert.equal(await openDockSettings(game({[DOCK_MODULE_ID]: dock({api: {contract: DOCK_CONTRACT}})})), false);
  await assert.rejects(openDockSettings(game({[DOCK_MODULE_ID]: dock({api: {contract: DOCK_CONTRACT, open: async () => { throw new Error('Only GMs may open the Dock settings'); }}})})), /Only GMs/);
});

test('the manifest declares the hand-off, nothing else changed, and the module imports nothing from the Dock', () => {
  const m = JSON.parse(read('../module.json'));
  assert.deepEqual(m.flags, {'ashen-gate': {defersDockTo: 'ag-dock/1'}}); assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
  // 0.121.0: the only relationship is the dnd5e system; no hard dependency on the Dock either way.
  assert.deepEqual(Object.keys(m.relationships ?? {}), ['systems'], 'no module dependency either way');
  assert.deepEqual(m.relationships.systems.map(s => s.id), ['dnd5e']);
  const scripts = fs.readdirSync(new URL('../scripts/', import.meta.url)).filter(f => /\.m?js$/.test(f));
  for (const f of scripts) assert.doesNotMatch(read(`../scripts/${f}`).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, ''), /from\s+['"][^'"]*ashen-gate-dock[^'"]*['"]/, `${f} imports nothing from the Dock`);
  assert.doesNotMatch(read('../scripts/dock-handoff.js').replace(/\/\*[\s\S]*?\*\//g, ''), /\bimport\b/);
});

test('manifest handshake: when the Dock ships in this checkout, each side declares what the other reads', () => {
  const path = new URL('../../ashen-gate-dock/module.json', import.meta.url);
  if (!fs.existsSync(path)) return; // the Dock lands in its own change
  const d = JSON.parse(fs.readFileSync(path, 'utf8'));
  assert.equal(dockOwnsChrome(game({[DOCK_MODULE_ID]: {active: true, flags: d.flags}})), true, 'Manager recognises the Dock\'s manifest');
  assert.equal(JSON.parse(read('../module.json')).flags['ashen-gate'].defersDockTo, d.flags['ashen-gate-dock'].provides[0], 'the Dock recognises Manager\'s');
});

test('wiring: with the Dock on, every dock and chrome install is skipped; the directory filters are not; decided once at ready', () => {
  const main = read('../scripts/main.js');
  const ready = main.slice(main.indexOf('dockOwns=dockOwnsChrome(game);'));
  const open = ready.indexOf('if(!dockOwns){'), close = ready.indexOf('\n  }\n', open);
  assert.ok(open > 0 && close > open);
  const inside = ready.slice(open, close), outside = ready.slice(close);
  for (const name of ['migrateSidebarTabs', 'installSidebarTabHider', 'sceneControlHider?.attach', 'startSidebarCollapsed', 'installSidebarIdleCollapse', 'installPlayerDock', 'installGmDock']) {
    assert.ok(inside.includes(name), `${name} is inside the Dock-off block`); assert.ok(!outside.includes(`${name}(`) || name === 'sceneControlHider?.attach', `${name} not repeated outside`);
  }
  assert.ok(outside.includes('installDirectoryFilter({'), 'the directory filters stay');
  assert.equal((main.match(/dockOwns=dockOwnsChrome\(game\)/g) ?? []).length, 1);
  assert.match(main, /if\(dockOwns\)return openDockSettings\(game,\{tab:'gm'\}\);return openGmDockCustomizer\(\)/, 'gmDock.customize forwards while the Dock is on');
  assert.match(main, /case "dock-open-settings":/);
});

test('every setting key is still registered with the same name and scope (no data change, rollback keeps its values)', () => {
  const regs = [];
  const g = {settings: {register: (ns, key, cfg) => regs.push([key, cfg.scope])}};
  registerAppearanceSettings({game: g, namespace: 'ashen-gate-manager'}); registerGmDockSettings({game: g, namespace: 'ashen-gate-manager'});
  const keys = Object.fromEntries(regs);
  for (const k of ['playerDock', 'playerDockCorner', 'dockSceneControls', 'hidePlayerSceneTools', 'hidePlayersList', 'collapsePlayerSidebar', 'autoCollapseSeconds', 'pullSceneNavigationLeft', 'hideLaunchersWithDock', 'playerSidebarTabs', 'hideJournalsTab', 'hideCompendiumsTab', 'chatOnlySidebar', 'moveSceneNavigation', 'playerHandoutsOnly', 'playersFolderOnly']) assert.equal(keys[k], 'world', k);
  assert.equal(keys.gmDock, 'client'); assert.equal(keys.gmDockCorner, 'client'); assert.equal(keys.gmDockLayout, 'user');
  assert.equal(PLAYER_SCREEN_FLAGS.length, 7);
});

// ---- Dock absent: the old behaviour, the old markup
test('Dock absent: GM Setup renders the whole Player dock and GM dock panels as in 0.107.1; the pointer is not part of them', () => {
  const tpl = withoutDock(read('../templates/manager.hbs'));
  for (const marker of ['data-ag-setup-screen="playerDock"', 'data-ag-setup-dock-corner', 'data-ag-setup-tab=', 'data-ag-setup-screen="hideSceneTools"', 'data-ag-setup-screen="hidePlayersList"', 'data-ag-setup-screen="collapsePlayerSidebar"',
    'data-ag-setup-autocollapse', 'data-ag-setup-screen="hideLaunchersWithDock"', 'data-ag-setup-handouts-only', 'data-ag-setup-players-only', 'data-ag-setup-gmdock', 'data-ag-action="gmdock-customize"']) assert.ok(tpl.includes(marker), marker);
  assert.ok(!tpl.includes('dock-open-settings') && !tpl.includes('Managed by the Dock module') && !tpl.includes('dockOwns'));
});

test('Dock present: both sub-tabs show the pointer panel with Open Dock settings…; no dock control is in the form; the directory filters are in General', () => {
  const tpl = withDock(read('../templates/manager.hbs'));
  const screen = tpl.slice(tpl.indexOf('{{{setupPanels.screen}}}'), tpl.indexOf('{{{setupPanels.gmdock}}}')), gm = tpl.slice(tpl.indexOf('{{{setupPanels.gmdock}}}'), tpl.indexOf('{{{setupPanels.sources}}}'));
  for (const panel of [screen, gm]) {
    assert.match(panel, /Managed by the Dock module/); assert.match(panel, /data-ag-action="dock-open-settings"[^>]*>[\s\S]*Open Dock settings…/);
    assert.doesNotMatch(panel, /data-ag-setup-screen=|data-ag-setup-dock-corner|data-ag-setup-tab=|data-ag-setup-autocollapse|data-ag-setup-gmdock|gmdock-customize|data-ag-tab-preset/);
  }
  assert.doesNotMatch(screen, /data-ag-setup-handouts-only|data-ag-setup-players-only/, 'the directory filters moved to General');
  const general = tpl.slice(tpl.indexOf('{{{setupPanels.general}}}'), tpl.indexOf('{{{setupPanels.screen}}}'));
  assert.match(general, /aria-label="Directory filters"/); assert.match(general, /data-ag-setup-handouts-only/); assert.match(general, /data-ag-setup-players-only/);
  assert.doesNotMatch(screen, /Hide Foundry's own interface|Sidebar tabs|<h4>Scene controls|Launchers/);
  assert.equal((tpl.match(/data-ag-action="dock-open-settings"/g) ?? []).length, 2, 'one button per sub-tab');
});

test('saving GM Setup with the dock controls absent writes none of the dock settings (a missing control is not "off")', async () => {
  const root = {querySelector: sel => sel === '[data-ag-setup-handouts-only]' ? {checked: true} : null, querySelectorAll: () => []};
  const values = readGmSetupForm(root);
  assert.deepEqual(Object.keys(values).filter(k => values[k] !== undefined), ['playerHandoutsOnly']);
  const writes = [];
  const ap = createAppearanceController({getSetting: () => false, setSetting: async (k, v) => { writes.push(k); }, currentUser: () => ({id: 'g', isGM: true})});
  const out = await saveGmSetup(values, {game: {user: {isGM: true}}, moduleId: 'ashen-gate-manager', appearance: ap, gmDock: {get: () => true, set: async () => writes.push('gmDock')}});
  assert.equal(out.ok, true); assert.deepEqual(writes, ['playerHandoutsOnly']);
});

test('Dock absent: the player dock is still drawn from the same code with the same buttons (the Downtime entry included)', async () => {
  const doc = new FakeDocument(); doc.body.classList = {add() {}, remove() {}, toggle: () => false, contains: () => false}; doc.documentElement = {style: {setProperty() {}, removeProperty() {}}};
  const access = {contract: 'ag-player-access/1', getState: () => ({contract: 'ag-player-access/1', audience: 'player', playerAccessEnabled: true})};
  const g = {user: {isGM: false, id: 'p1'}, modules: new Map([['ashen-gate-downtime', {active: true, api: {open() {}, playerAccess: access}}]])};
  const d = applyPlayerDock({game: g, doc, appearance: {getState: () => ({playerDock: true}), subscribe: () => () => {}}, getUi: () => ({notifications: {warn() {}}}), peek: {}, memory: {}, storage: fakeStorage(), layout: null, setTimer: () => 0, clearTimer: () => {}});
  assert.ok(d); d.querySelector('[data-agm-dock="ashen-gate"]').click();
  for (let i = 0; i < 6; i++) await new Promise(r => setTimeout(r, 0));
  assert.ok(d.querySelector('[data-agm-launcher="ashen-gate-downtime"]'));
});
