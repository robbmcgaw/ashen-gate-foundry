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
import {registerGmDockSettings} from '../scripts/gm-dock-settings.js';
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

test('saving GM Setup with the dock controls absent writes none of the dock settings (a missing control is not "off")', async () => {
  const root = {querySelector: sel => sel === '[data-ag-setup-handouts-only]' ? {checked: true} : null, querySelectorAll: () => []};
  const values = readGmSetupForm(root);
  assert.deepEqual(Object.keys(values).filter(k => values[k] !== undefined), ['playerHandoutsOnly']);
  const writes = [];
  const ap = createAppearanceController({getSetting: () => false, setSetting: async (k, v) => { writes.push(k); }, currentUser: () => ({id: 'g', isGM: true})});
  const out = await saveGmSetup(values, {game: {user: {isGM: true}}, moduleId: 'ashen-gate-manager', appearance: ap, gmDock: {get: () => true, set: async () => writes.push('gmDock')}});
  assert.equal(out.ok, true); assert.deepEqual(writes, ['playerHandoutsOnly']);
});


// 0.121.0: General Manager's own copy of the docks is gone; the Dock module draws them.
test('wiring: General Manager installs no dock or player-screen chrome at all; the directory filters stay; customize forwards to the Dock', () => {
  const main = read('../scripts/main.js');
  for (const name of ['installSidebarTabHider', 'installSceneControlHider', 'startSidebarCollapsed', 'installSidebarIdleCollapse', 'installPlayerDock', 'installGmDock', 'openGmDockCustomize', 'if(!dockOwns){'])
    assert.ok(!main.includes(name), `${name} is gone`);
  assert.ok(main.includes('installDirectoryFilter({'), 'the directory filters stay');
  assert.equal((main.match(/dockOwns=dockOwnsChrome\(game\)/g) ?? []).length, 1);
  assert.match(main, /if\(dockOwns\)return openDockSettings\(game,\{tab:'gm'\}\);return toast\(/, 'gmDock.customize forwards to the Dock, or says to turn it on');
  assert.match(main, /case "dock-open-settings":/);
  for (const f of ['player-dock', 'gm-dock', 'gm-dock-layout', 'gm-dock-customize', 'dock-controls', 'dock-core', 'scene-controls', 'sidebar-tabs', 'sidebar-collapse', 'sidebar-idle', 'popout-position'])
    assert.ok(!fs.existsSync(new URL(`../scripts/${f}.js`, import.meta.url)), `${f}.js removed`);
  assert.ok(!JSON.parse(read('../module.json')).styles.includes('styles/player-dock.css'));
});

test('every setting key is still registered with the same name and scope, so the Dock can still copy them', () => {
  const regs = [];
  const g = {settings: {register: (ns, key, cfg) => regs.push([key, cfg.scope, cfg.config])}};
  registerAppearanceSettings({game: g, namespace: 'ashen-gate-manager'}); registerGmDockSettings({game: g, namespace: 'ashen-gate-manager'});
  const keys = Object.fromEntries(regs.map(([k, scope]) => [k, scope]));
  for (const k of ['playerDock', 'playerDockCorner', 'dockSceneControls', 'hidePlayerSceneTools', 'hidePlayersList', 'collapsePlayerSidebar', 'autoCollapseSeconds', 'pullSceneNavigationLeft', 'hideLaunchersWithDock', 'playerSidebarTabs'])
    assert.ok(keys[k], `${k} registered`);
  assert.equal(keys.gmDock, 'client'); assert.equal(keys.gmDockCorner, 'client'); assert.equal(keys.gmDockLayout, 'user');
  assert.ok(regs.filter(([k]) => k.startsWith('gmDock')).every(([, , config]) => config === false), 'never shown in Configure Settings');
});
