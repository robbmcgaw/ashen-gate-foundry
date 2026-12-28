// This module registers its own Ashen Gate | Dock entry (ag-dock/1). Mocked Foundry: logic, not the live dock.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
import {validateEntry} from '../../ashen-gate-dock/scripts/registry.js';
import {ashenFallbackEntries} from '../../ashen-gate-dock/scripts/presets/ashen-fallback.js';

const IDS = ['manager', 'appearance'];
// The Dock label is the window's name: read it from the window titles in main.js and module.json, not from a second copy here.
const mainSource = readFileSync(new URL('../scripts/main.js', import.meta.url), 'utf8');
const APPEARANCE_NAME = mainSource.match(/title:'Ashen Gate \| (My Appearance)'/)[1];
const MANAGER_NAME = JSON.parse(readFileSync(new URL('../module.json', import.meta.url), 'utf8')).title.split('| ').pop();
// Appearance is registered by Manager alone (0.111.0); the Dock's fallback table does not carry it.
const NO_FALLBACK = ['appearance'];
const FIELDS = ['id', 'moduleId', 'label', 'icon', 'tooltip', 'group', 'placement', 'audience', 'gating', 'order', 'gmOrder'];
const fallback = new Map(ashenFallbackEntries(() => new Map()).map(e => [e.id, e]));
const pick = entry => Object.fromEntries(FIELDS.map(k => [k, entry[k]]));

test('registers exactly the expected ids, each one the Dock fallback also has', () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), IDS);
  for (const id of IDS.filter(i => !NO_FALLBACK.includes(i))) assert.ok(fallback.has(id), `${id} is missing from the Dock fallback table`);
});

test('parity: each registered entry equals the Dock fallback entry (id, label, icon, group, order, audience and the rest)', () => {
  for (const entry of DOCK_ENTRIES.filter(e => !NO_FALLBACK.includes(e.id))) {
    const real = validateEntry(entry), fb = validateEntry(fallback.get(entry.id), 'fallback');
    assert.deepEqual(pick(real), pick(fb), entry.id);
    assert.equal(Boolean(real.toggle), Boolean(fb.toggle), `${entry.id} toggle`);
  }
});

test('open() calls the module\'s own api.open() and says so; a missing or inactive module does nothing and never throws', async () => {
  for (const entry of DOCK_ENTRIES.filter(e => !e.toggle && !NO_FALLBACK.includes(e.id))) {
    let opened = 0;
    globalThis.game = {modules: new Map([[entry.moduleId, {active: true, api: {open: () => { opened++; }}}]])};
    assert.equal(await entry.open(), true);
    assert.equal(opened, 1);
    globalThis.game = {modules: new Map([[entry.moduleId, {active: false, api: {open: () => { opened++; }}}]])};
    assert.equal(await entry.open(), false);
    globalThis.game = {modules: new Map([[entry.moduleId, {active: true, api: {}}]])};
    assert.equal(await entry.open(), false);
    assert.equal(opened, 1);
  }
  delete globalThis.game;
});

test('Appearance entry: everyone sees it, ungated, in Setup; open() calls api.appearance.openMyAppearance and never throws without it', async () => {
  const entry = DOCK_ENTRIES.find(e => e.id === 'appearance');
  const real = validateEntry(entry);
  assert.deepEqual([real.moduleId, real.label, real.audience, real.gating, real.group, real.placement], ['ashen-gate-manager', APPEARANCE_NAME, 'both', 'none', 'setup', 'menu']);
  let opened = 0;
  globalThis.game = {modules: new Map([['ashen-gate-manager', {active: true, api: {appearance: {openMyAppearance: () => { opened++; }}}}]])};
  assert.equal(await entry.open(), true); assert.equal(opened, 1);
  globalThis.game = {modules: new Map([['ashen-gate-manager', {active: false, api: {appearance: {openMyAppearance: () => { opened++; }}}}]])};
  assert.equal(await entry.open(), false);
  globalThis.game = {modules: new Map([['ashen-gate-manager', {active: true, api: {}}]])};
  assert.equal(await entry.open(), false);
  assert.equal(opened, 1);
  delete globalThis.game;
});

test('the Dock label of the manager entry is the window name from module.json (not a short form)', () => {
  assert.equal(DOCK_ENTRIES.find(e => e.id === 'manager').label, MANAGER_NAME);
  assert.equal(fallback.get('manager').label, MANAGER_NAME);
});
