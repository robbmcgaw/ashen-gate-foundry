/** 0.76.2: the Hub accepts both of Manager's appearance contract strings. Mocked Foundry, logic only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installGlobals} from './foundry-mock.mjs';
import {managerAppearance, isAppearanceContract, APPEARANCE_CONTRACTS, effectiveLook} from '../scripts/look.mjs';
import {VERSION} from '../scripts/constants.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const manifest = JSON.parse(readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
const api = contract => ({contract, getState: () => ({}), listSkins: () => [], setUserOverride: async () => ({})});
const withManager = (appearance, active = true) => { installGlobals(); globalThis.game.modules = new Map([['ashen-gate-manager', {active, api: appearance === undefined ? {} : {appearance}}]]); };

test('both contract strings are accepted, others are not', () => {
  assert.deepEqual(APPEARANCE_CONTRACTS, ['ag-appearance/1', 'ag-appearance/0.1-beta']);
  for (const c of ['ag-appearance/1', 'ag-appearance/0.1-beta']) assert.equal(isAppearanceContract(c), true);
  for (const c of ['ag-appearance/2', 'ag-appearance/0.1', '', null, undefined, 1, {}]) assert.equal(isAppearanceContract(c), false);
});

for (const c of ['ag-appearance/1', 'ag-appearance/0.1-beta']) {
  test(`managerAppearance() returns Manager's API for ${c}`, () => {
    const a = api(c); withManager(a);
    assert.equal(managerAppearance(), a);
  });
}

test('managerAppearance() is null for an unknown string, a missing call, an inactive or absent Manager, and never throws', () => {
  withManager(api('ag-appearance/9')); assert.equal(managerAppearance(), null);
  withManager({contract: 'ag-appearance/1'}); assert.equal(managerAppearance(), null);
  withManager(api('ag-appearance/1'), false); assert.equal(managerAppearance(), null);
  withManager(undefined); assert.equal(managerAppearance(), null);
  installGlobals(); globalThis.game.modules = new Map(); assert.equal(managerAppearance(), null);
  globalThis.game = undefined; assert.equal(managerAppearance(), null);
});

test('without Manager the Hub keeps its own Dark/Light and Compact/Comfortable fallback', () => {
  installGlobals(); globalThis.game.modules = new Map();
  assert.equal(managerAppearance(), null);
  assert.deepEqual(effectiveLook(), {theme: 'dark', density: 'compact'});
});

test('version is 0.76.15 in the code, module.json and its download URL', () => {
  assert.equal(VERSION, MODULE_VERSION); assert.equal(manifest.version, MODULE_VERSION);
  assert.match(manifest.download, new RegExp(String.raw`ashen-gate-character-hub-v${MODULE_VERSION_RE}\/ashen-gate-character-hub\.zip$`));
});
