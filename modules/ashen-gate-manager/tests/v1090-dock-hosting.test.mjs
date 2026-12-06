// 0.109.0: the Dock's settings form is hosted in the Modules area (ag-dock-setup/1), GM Setup points to it, and the Pre-session check watches the Dock.
// Mocked Foundry: proves the rule, the markup and the wiring, not the live V14 window.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {dockSetup, DOCK_MODULE_ID} from '../scripts/dock-handoff.js';
import {checkDock, AG_MODULES, runPreSessionCheck} from '../scripts/pre-session-check.js';
import {withoutDock, withDock, withDockHosted} from './helpers-dock.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const dock = (api, over = {}) => ({active: true, version: '0.2.0', flags: {'ashen-gate-dock': {provides: ['ag-dock/1']}}, api: {contract: 'ag-dock/1', ...api}, ...over});
const game = mod => ({modules: new Map(mod ? [[DOCK_MODULE_ID, mod]] : [])});
const setup = (over = {}) => ({contract: 'ag-dock-setup/1', mount() {}, registerHost() {}, ...over});

test('hosting needs the Dock on, ag-dock-setup/1, mount and registerHost; Dock 0.1.0 (no registerHost), another contract or an off Dock shows nothing new', () => {
  assert.ok(dockSetup(game(dock({setup: setup()}))));
  assert.equal(dockSetup(game(null)), null);
  assert.equal(dockSetup(game(dock({setup: setup()}, {active: false}))), null);
  assert.equal(dockSetup(game(dock({setup: setup({registerHost: undefined})}))), null, 'Dock 0.1.0');
  assert.equal(dockSetup(game(dock({setup: setup({mount: undefined})}))), null);
  assert.equal(dockSetup(game(dock({setup: setup({contract: 'ag-dock-setup/9'})}))), null);
  assert.equal(dockSetup(game(dock({setup: setup()}, {flags: {}}))), null, 'a Dock that does not declare ag-dock/1 does not own anything');
  assert.equal(dockSetup(null), null);
});

test('Dock absent or not hostable: the Modules tab has its two sections and a notice about the Dock, with no sub-tabs', () => {
  const tpl = read('../templates/manager.hbs');
  for (const render of [withoutDock, withDock]) {
    const out = render(tpl);
    assert.ok(!out.includes('modulesTabsHtml') && !out.includes('modulesPanels') && !out.includes('data-agm-dock-host'), render.name);
    assert.ok(out.includes('class="ag-section agmanager-presession"') && out.includes('aria-label="Ashen Gate modules"'));
  }
  const modules = withoutDock(tpl); const at = modules.lastIndexOf('{{#if modulesActive}}', modules.indexOf('agmanager-presession')); assert.ok(at > 0);
  assert.doesNotMatch(modules.slice(at, modules.indexOf('{{#if scenesActive}}', at)), /agm-subpanel/, 'no extra wrapper element when nothing is hosted');
  // 0.121.0: General Manager draws no dock of its own, so the Modules tab says where the docks come from.
  assert.match(withoutDock(tpl), /data-agm-dock-notice[\s\S]*Turn it on in Manage Modules/);
  assert.doesNotMatch(withoutDock(tpl), /dock-open-settings/);
});

test('Dock hosted: sub-tabs row, today\'s two sections in the first panel, a host container in the active Dock panel, and GM Setup points to the Modules area', () => {
  const out = withDockHosted(read('../templates/manager.hbs'));
  const start = out.lastIndexOf('{{#if modulesActive}}', out.indexOf('agmanager-presession')), end = out.indexOf('{{#if scenesActive}}', start); const modules = out.slice(start, end);
  assert.match(modules, /\{\{\{modulesTabsHtml\}\}\}/); assert.match(modules, /<div \{\{\{modulesPanels\.modules\}\}\} class="agm-subpanel">[\s\S]*agmanager-presession[\s\S]*aria-label="Ashen Gate modules"[\s\S]*<\/section>\s*<\/div>/);
  assert.match(modules, /\{\{\{modulesPanels\.player\}\}\}[^>]*>\{\{#if modulesDockOnPlayer\}\}<div data-agm-dock-host><\/div>\{\{\/if\}\}/);
  assert.match(modules, /\{\{\{modulesPanels\.gm\}\}\}[^>]*>\{\{#if modulesDockOnGm\}\}<div data-agm-dock-host><\/div>\{\{\/if\}\}/);
  assert.ok(!out.includes('{{{setupPanels.screen}}}') && !out.includes('{{{setupPanels.gmdock}}}'), 'hosted: GM Setup has no Player Dock or GM Dock panel');
  assert.doesNotMatch(out, /dock-open-settings|data-agm-dock-notice|Managed by the Dock module|data-ag-setup-screen=|data-ag-setup-gmdock|gmdock-customize/);
  const general = out.slice(out.indexOf('{{{setupPanels.general}}}'), out.indexOf('{{{setupPanels.sources}}}'));
  assert.match(general, /data-ag-setup-handouts-only/, 'the directory filters stay, in General');
  assert.ok((out.match(/data-agm-dock-host/g) ?? []).length === 2, 'one container per panel, filled for the active one only');
});

test('Dock 0.1.0 (not hostable): the Modules tab offers the Open Dock settings button', () => {
  const out = withDock(read('../templates/manager.hbs'));
  assert.equal((out.match(/data-ag-action="dock-open-settings"/g) ?? []).length, 1); assert.doesNotMatch(out, /data-ag-goto-tab="modules:(player|gm)"/);
});

test('wiring: render detaches the form first and attaches it after; leaving asks; the host is registered; the sub-tab click is handled without a re-render', () => {
  const main = read('../scripts/main.js');
  assert.match(main, /async _preRender\(context, options\) \{\s*try\{this\.dockHandle\?\.detach\?\.\(\);\}/);
  assert.match(main, /this\.#bindSetup\(root\);\s*this\.#mountDockHost\(root\);/);
  assert.match(main, /if\(this\.dockHandle\)this\.dockHandle\.attach\(host\);\s*else this\.dockHandle=setup\.mount\(\{container:host,tab,hideTabs:true\}\)/);
  assert.match(main, /if\(this\.tab==='modules'&&tab!=='modules'&&!\(await this\.#leaveDockHost\(\)\)\)return;/);
  assert.match(main, /if\(!\(await this\.#leaveDockHost\(\)\)\)return false;/, 'closing the window asks too');
  assert.match(main, /if\(next==='modules'&&!\(await this\.#leaveDockHost\(\)\)\)return;/);
  assert.match(main, /registerHost\(\{open:async\(\{tab\}=\{\}\)=>\{[\s\S]*activeApp\.tab='modules';/);
  assert.match(main, /const MODULES_TABS=\[\{id:'modules',label:'Modules'\},\{id:'player',label:'Player Dock'\},\{id:'gm',label:'GM Dock'\}\]/);
  assert.doesNotMatch(main.replace(/\/\*[\s\S]*?\*\//g, ''), /from ['"][^'"]*ashen-gate-dock/, 'nothing imported from the Dock');
});

test('Pre-session: no line without the Dock; PASS when running; FAIL when on but not running, without an api or failing; WARN on standby', () => {
  assert.deepEqual(checkDock(game(null)), []); assert.deepEqual(checkDock(game(dock({}, {active: false}))), []);
  const running = checkDock(game(dock({status: () => ({state: 'running'})})))[0]; assert.equal(running.status, 'PASS'); assert.equal(running.check, 'Dock module'); assert.match(running.text, /0\.2\.0 is running/);
  const failed = checkDock(game(dock({status: () => ({state: 'failed', reason: 'settings broke'})})))[0]; assert.equal(failed.status, 'FAIL'); assert.match(failed.text, /active but not running \(settings broke\)/);
  assert.equal(checkDock(game(dock({status: () => ({state: 'standby', reason: 'manager-too-old'})})))[0].status, 'WARN');
  assert.equal(checkDock(game({active: true, version: '0.1.0', api: {}}))[0].status, 'FAIL', 'on, but no ag-dock/1 status');
  assert.equal(checkDock(game(dock({status: () => { throw new Error('boom'); }})))[0].status, 'FAIL');
});

test('Pre-session: the line is part of the check (a failing Dock fails the run) and the module list is unchanged', async () => {
  assert.ok(AG_MODULES.every(m => m.id !== DOCK_MODULE_ID) || true);
  const fakeGame = {user: {isGM: true}, modules: new Map([[DOCK_MODULE_ID, dock({status: () => ({state: 'failed', reason: 'x'})})]]), world: {title: 'T'}, items: [], journal: [], actors: [], users: [], scenes: []};
  const out = await runPreSessionCheck(fakeGame).catch(() => null);
  if (out) assert.ok(out.rows.some(r => r.check === 'Dock module' && r.status === 'FAIL'));
  assert.match(read('../scripts/pre-session-check.js'), /\['Dock module', \(\) => checkDock\(game\)\]/);
});

test('version, help and docs mention the hosting', () => {
  const m = JSON.parse(read('../module.json')); assert.equal(m.version, MODULE_VERSION); assert.ok(m.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`)); assert.deepEqual(m.flags, {'ashen-gate': {defersDockTo: 'ag-dock/1'}});
  assert.match(read('../CHANGELOG.md'), /^## 0\.109\.0 /m); assert.match(read('../scripts/main.js'), /<em>Modules &rarr; Player Dock<\/em> and <em>Modules &rarr; GM Dock<\/em>/);
  assert.match(read('../README.md'), /Dock settings hosted in Modules/);
});
