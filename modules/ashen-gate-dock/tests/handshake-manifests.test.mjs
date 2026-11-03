// Both sides of the ownership switch read each other's manifest. When both ship in this checkout, they must agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {decideOwnership} from '../scripts/presets/ashen-handshake.js';

test('General Manager\'s manifest declares the hand-off the Dock reads: the Dock runs, and nobody draws two docks', () => {
  const path = new URL('../../ashen-gate-manager/module.json', import.meta.url);
  const manager = JSON.parse(fs.readFileSync(path, 'utf8'));
  if (!manager.flags?.['ashen-gate']) return; // an older General Manager: the Dock stands by (covered in ownership-api.test.mjs)
  const dock = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  const game = {modules: new Map([['ashen-gate-manager', {active: true, flags: manager.flags}]])};
  assert.deepEqual(decideOwnership(game), {mode: 'run', reason: 'manager-defers'});
  assert.equal(manager.flags['ashen-gate'].defersDockTo, dock.flags['ashen-gate-dock'].provides[0]);
});
