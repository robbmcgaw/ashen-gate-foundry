// 0.110.1: Pre-session check "Battle Sim: Multiattack data". Mocked Foundry; proves the logic and wiring, not the live V14 UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {checkBattleSim, runPreSessionCheck} from '../scripts/pre-session-check.js';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const ID = 'ashen-gate-battle-sim';
const sim = (api, over = {}) => ({active: true, version: '0.3.3', api, ...over});
const game = (mod, actors = []) => ({user: {isGM: true}, modules: new Map(mod ? [[ID, mod]] : []), actors, world: {title: 'T'}, items: [], journal: [], users: [], scenes: []});

test('no line when Battle Sim is absent, off, or has no checkRoster; never throws', async () => {
  assert.deepEqual(await checkBattleSim(game(null)), []);
  assert.deepEqual(await checkBattleSim(game(sim({checkRoster: () => []}, {active: false}))), []);
  assert.deepEqual(await checkBattleSim(game(sim({}))), []);
  assert.deepEqual(await checkBattleSim(game(sim(null))), []);
  assert.deepEqual(await checkBattleSim(game(sim({checkRoster: () => { throw new Error('GM only'); }}))), []);
  assert.deepEqual(await checkBattleSim(game(sim({checkRoster: async () => { throw new Error('boom'); }}))), []);
  assert.deepEqual(await checkBattleSim(game(sim({checkRoster: () => 'nope'}))), []);
  assert.deepEqual(await checkBattleSim({}), []);
  assert.deepEqual(await checkBattleSim(null), []);
});

test('PASS when no creature has a problem; WARN names each creature once; the world actors are what is checked', async () => {
  let given;
  const actors = [{name: '[TEST] Beast'}];
  const pass = await checkBattleSim(game(sim({checkRoster: s => { given = s; return []; }}), actors));
  assert.equal(given, actors);
  assert.equal(pass.length, 1); assert.equal(pass[0].check, 'Battle Sim: Multiattack data'); assert.equal(pass[0].status, 'PASS');
  const rows = [{creature: '[TEST] Ogre', feature: 'Multiattack', problem: 'missing', hint: 'h'}, {creature: '[TEST] Ogre', feature: 'Extra Attack', problem: 'invalid', hint: 'h'}, {creature: '[TEST] Veteran', feature: 'Multiattack', problem: 'missing', hint: 'h'}];
  const warn = await checkBattleSim(game(sim({checkRoster: async () => rows})));
  assert.equal(warn[0].status, 'WARN'); assert.match(warn[0].text, /2 creatures .*: \[TEST\] Ogre, \[TEST\] Veteran\./);
  assert.equal((warn[0].text.match(/\[TEST\] Ogre/g) ?? []).length, 1);
});

test('the line is part of runPreSessionCheck and a throwing Battle Sim does not break the run', async () => {
  const ok = await runPreSessionCheck(game(sim({checkRoster: () => [{creature: '[TEST] Ogre'}]})));
  assert.ok(ok.rows.some(r => r.check === 'Battle Sim: Multiattack data' && r.status === 'WARN'));
  const bad = await runPreSessionCheck(game(sim({checkRoster: () => { throw new Error('x'); }})));
  assert.ok(!bad.rows.some(r => r.check === 'Battle Sim: Multiattack data'));
  const off = await runPreSessionCheck(game(null));
  assert.ok(!off.rows.some(r => r.check === 'Battle Sim: Multiattack data'));
});

test('Manager imports nothing from Battle Sim and does not depend on it', () => {
  const src = fs.readFileSync(new URL('../scripts/pre-session-check.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(src, /from ['"][^'"]*battle-sim/);
  const mod = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.ok(!JSON.stringify(mod.relationships ?? {}).includes(ID));
  assert.equal(mod.version, MODULE_VERSION); assert.ok(mod.download.endsWith(`/ashen-gate-manager-v${MODULE_VERSION}/ashen-gate-manager.zip`));
});
