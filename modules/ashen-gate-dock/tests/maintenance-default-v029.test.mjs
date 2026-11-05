/** 0.2.9: the Maintenance dialog only makes "Copy settings now" the default choice when there is something to copy
 *  (mocked DialogV2; logic only). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {openMaintenance, copyableCount} from '../scripts/maintenance.js';

const rows = actions => actions.map(action => ({action}));

test('copyableCount counts copy and derived rows only', () => {
  assert.equal(copyableCount(rows(['copy', 'derived', 'keep', 'skip'])), 2);
  assert.equal(copyableCount([]), 0);
});

test('with nothing to copy no choice is the default; Close is first', async () => {
  let seen = null;
  globalThis.foundry = {applications: {api: {DialogV2: {wait: async opts => { seen = opts; return null; }}}}};
  const game = {user: {isGM: true}, modules: {get: () => null}, settings: {get() { return undefined; }, storage: new Map()}, users: []};
  const storage = {getItem: () => null, setItem() {}, removeItem() {}};
  const choice = await openMaintenance({game, storage, notify() {}});
  assert.equal(choice, null);
  assert.equal(seen.buttons[0].action, 'cancel');
  assert.equal(seen.buttons.find(b => b.action === 'copy').default, false);
  delete globalThis.foundry;
});
