// This module registers its own Ashen Gate | Dock entry (ag-dock/1). Mocked Foundry: logic, not the live dock.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
import {validateEntry} from '../../ashen-gate-dock/scripts/registry.js';
import {ashenFallbackEntries} from '../../ashen-gate-dock/scripts/presets/ashen-fallback.js';

const IDS = ['utilities', 'conditions'];
const FIELDS = ['id', 'moduleId', 'label', 'icon', 'tooltip', 'group', 'placement', 'audience', 'gating', 'order', 'gmOrder'];
const fallback = new Map(ashenFallbackEntries(() => new Map()).map(e => [e.id, e]));
const pick = entry => Object.fromEntries(FIELDS.map(k => [k, entry[k]]));

test('registers exactly the expected ids, each one the Dock fallback also has', () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), IDS);
  for (const id of IDS) assert.ok(fallback.has(id), `${id} is missing from the Dock fallback table`);
});

test('parity: each registered entry equals the Dock fallback entry (id, label, icon, group, order, audience and the rest)', () => {
  for (const entry of DOCK_ENTRIES) {
    const real = validateEntry(entry), fb = validateEntry(fallback.get(entry.id), 'fallback');
    assert.deepEqual(pick(real), pick(fb), entry.id);
    assert.equal(Boolean(real.toggle), Boolean(fb.toggle), `${entry.id} toggle`);
  }
});

test('open() calls the module\'s own api.open() and says so; a missing or inactive module does nothing and never throws', async () => {
  for (const entry of DOCK_ENTRIES.filter(e => !e.toggle)) {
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

test('Conditions toggles the overlay through Utilities\' own api and reports whether it is open', async () => {
  const entry = DOCK_ENTRIES.find(e => e.id === 'conditions');
  let open = false;
  const conditions = {toggleOverlay: async () => { open = !open; }, isOverlayOpen: () => open};
  globalThis.game = {modules: new Map([['ashen-gate-utilities', {active: true, api: {conditions}}]])};
  assert.equal(await entry.toggle.isOpen(), false);
  await entry.open();
  assert.equal(await entry.toggle.isOpen(), true);
  await entry.toggle.close();
  assert.equal(await entry.toggle.isOpen(), false);
  // The older api: openOverlay only, never shown as pressed.
  globalThis.game = {modules: new Map([['ashen-gate-utilities', {active: true, api: {conditions: {openOverlay: async () => { open = true; }}}}]])};
  assert.equal(await entry.open(), true);
  assert.equal(await entry.toggle.isOpen(), false);
  globalThis.game = {modules: new Map()};
  assert.equal(await entry.open(), false);
  delete globalThis.game;
});
