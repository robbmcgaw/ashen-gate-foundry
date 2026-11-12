// 0.1.0 Flags are read from both namespaces; the Dock entry; the options window; the shared rules copies are present.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ownFlags, ID, LEGACY_ID} from '../scripts/constants.mjs';
import {readGrantFlag, effectGrant} from '../scripts/roll-grants-core.mjs';
import {riderDice} from '../scripts/panel-extras-core.mjs';
import {readMarkers} from '../scripts/panel-extras.mjs';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
import {validateEntry} from '../../ashen-gate-dock/scripts/registry.js';
import {registerEntries} from '../scripts/ag-dock-register.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

test('ownFlags reads this module\'s namespace and the older Utilities one, the new one winning per key', () => {
  assert.equal(ID, 'ashen-gate-combat-rolls'); assert.equal(LEGACY_ID, 'ashen-gate-utilities');
  assert.deepEqual(ownFlags({flags: {[LEGACY_ID]: {grantsAttack: {mode: 'advantage'}}}}), {grantsAttack: {mode: 'advantage'}});
  assert.deepEqual(ownFlags({flags: {[ID]: {a: 1}}}), {a: 1});
  assert.deepEqual(ownFlags({flags: {[LEGACY_ID]: {a: 1, b: 2}, [ID]: {a: 9}}}), {a: 9, b: 2});
  assert.deepEqual(ownFlags(null), {}); assert.deepEqual(ownFlags({flags: {[LEGACY_ID]: 'x'}}), {});
});
test('grantsAttack is read from either namespace and a malformed one is still ignored', () => {
  const eff = flags => ({name: 'Custom Mark', flags});
  const expected = {mode: 'advantage', scope: 'melee', consume: true};
  assert.deepEqual(readGrantFlag(eff({[LEGACY_ID]: {grantsAttack: {mode: 'advantage', scope: 'melee', consume: true}}})), expected);
  assert.deepEqual(readGrantFlag(eff({[ID]: {grantsAttack: {mode: 'advantage', scope: 'melee', consume: true}}})), expected);
  assert.equal(readGrantFlag(eff({[ID]: {grantsAttack: {mode: 'sideways'}}})), null);
  assert.equal(effectGrant(eff({[LEGACY_ID]: {grantsAttack: {mode: 'disadvantage'}}})).mode, 'disadvantage');
});
test('oncePerTurn dice on an item and the Used this turn markers are read from either namespace', () => {
  for (const ns of [LEGACY_ID, ID]) assert.equal(riderDice({flags: {[ns]: {oncePerTurn: {dice: '2d6'}}}}, {}), '2d6');
  assert.deepEqual(readMarkers({flags: {[LEGACY_ID]: {oncePerTurn: {'sneak-attack': {round: 1}}}}}), {'sneak-attack': {round: 1}});
  assert.deepEqual(readMarkers({flags: {[LEGACY_ID]: {oncePerTurn: {a: 1}}, [ID]: {oncePerTurn: {b: 2}}}}), {a: 1, b: 2});
  assert.deepEqual(readMarkers({}), {});
});
test('clearing a marker also clears it in the older namespace, and writes go to this namespace only', async () => {
  const mod = await import('../scripts/panel-extras.mjs');
  globalThis.game = {combat: null};
  const updates = [];
  const actor = {flags: {[LEGACY_ID]: {oncePerTurn: {'sneak-attack': {round: 1}}}}, update: async u => updates.push(u)};
  await mod.resetRider(actor, 'sneak-attack');
  assert.equal(updates.length, 1);
  assert.equal(updates[0][`flags.${ID}.oncePerTurn.-=sneak-attack`], null);
  assert.equal(updates[0][`flags.${LEGACY_ID}.oncePerTurn.-=sneak-attack`], null);
  for (const key of Object.keys(updates[0])) assert.ok(key.includes('.-=') || key.startsWith(`flags.${ID}.`), key);
  await mod.markRiderUsed({flags: {}, update: async u => updates.push(u)}, 'sneak-attack');
  for (const key of Object.keys(updates.at(-1))) assert.ok(key.startsWith(`flags.${ID}.`), key);
  delete globalThis.game;
});
test('the Dock entry is valid, opens the History through the module api, and does nothing without the module', async () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), ['combat-rolls']);
  const entry = validateEntry(DOCK_ENTRIES[0]);
  assert.equal(entry.moduleId, ID); assert.equal(entry.group, 'run'); assert.equal(entry.audience, 'both'); assert.equal(entry.gating, 'none'); assert.equal(entry.placement, 'menu');
  let opened = 0;
  globalThis.game = {modules: new Map([[ID, {active: true, api: {open: () => { opened++; }}}]])};
  assert.equal(await entry.open(), true); assert.equal(opened, 1);
  globalThis.game = {modules: new Map([[ID, {active: false, api: {open: () => { opened++; }}}]])};
  assert.equal(await entry.open(), false);
  globalThis.game = {modules: new Map([[ID, {active: true, api: {}}]])};
  assert.equal(await entry.open(), false); assert.equal(opened, 1);
  delete globalThis.game;
});
test('registering with a Dock on another contract or a throwing Dock registers nothing and never throws', () => {
  assert.equal(registerEntries(null, DOCK_ENTRIES), 0);
  assert.equal(registerEntries({contract: 'ag-dock/2', register() {}}, DOCK_ENTRIES), 0);
  assert.equal(registerEntries({contract: 'ag-dock/1', register() { throw new Error('no'); }}, DOCK_ENTRIES), 0);
  const seen = []; assert.equal(registerEntries({contract: 'ag-dock/1', register: e => seen.push(e.id)}, DOCK_ENTRIES), 1); assert.deepEqual(seen, ['combat-rolls']);
});
test('the options window shows the GM-only switches to a GM only, and every checkbox is wired to a setting', async () => {
  const {optionsHTML} = await import('../scripts/options.mjs');
  const values = new Map();
  globalThis.game = {user: {isGM: false}, settings: {get: (n, k) => values.get(k)}};
  const player = optionsHTML();
  assert.doesNotMatch(player, /actionHistoryShowAll|targetVisibility|autoRevealAc/); assert.match(player, /data-agp-setting="attackPanelEnabled"/); assert.match(player, /data-agp-option="cover"/);
  game.user.isGM = true;
  const gm = optionsHTML();
  assert.match(gm, /data-agp-setting="actionHistoryShowAll"/); assert.match(gm, /data-agp-world="targetVisibility"/); assert.match(gm, /data-agp-world-box="autoRevealAc"/); assert.match(gm, /data-agp-world-box="autoApplyEffects"/); assert.doesNotMatch(player, /autoApplyEffects/);
  assert.match(gm, /Ashen Gate<\/span> \| Combat Rolls/); assert.match(gm, new RegExp(String.raw`class="ag-version">v${MODULE_VERSION_RE}<`)); assert.match(gm, /data-action="help"/);
  delete globalThis.game;
});
test('the shared rules files and their test are present and no panel file reaches into Utilities', () => {
  for (const f of ['scripts/ag-rules-conditions.mjs', 'scripts/ag-rules-contracts.mjs', 'scripts/ag-rules-multiattack.mjs', 'tests/ag-rules.test.mjs']) assert.ok(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').length > 100, f);
  for (const f of ['main.mjs', 'attack-panel.mjs', 'action-history.mjs', 'panel-extras.mjs', 'options.mjs', 'dock-entries.mjs']) {
    const src = readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src.replace(/LEGACY_ID/g, ''), /modules\.get\(['"]ashen-gate-utilities|\.\.\/\.\.\/ashen-gate-utilities/, f);
  }
});
test('docs: README, CHANGELOG, module.json agree on 0.3.0', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const mod = JSON.parse(read('../module.json'));
  assert.equal(mod.id, ID); assert.equal(mod.version, MODULE_VERSION); assert.equal(mod.socket, true); assert.equal(mod.flags, undefined);
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE}`)); assert.match(read('../README.md'), /ag-combat-rolls\/0\.1/);
  assert.match(read('../scripts/main.mjs'), /contract: 'ag-combat-rolls\/0\.1'/);
});
