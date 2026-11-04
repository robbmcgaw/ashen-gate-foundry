import test from 'node:test';
import assert from 'node:assert/strict';
import {dockEntry, registerWithDock, DOCK_CONTRACT} from '../scripts/dock-entry.mjs';

test('the Dock entry is for the GM and players, in Prep and rules, and opens Downtime', async () => {
  let opened = 0;
  const e = dockEntry({open: () => { opened++; }});
  assert.equal(e.id, 'downtime');
  assert.equal(e.moduleId, 'ashen-gate-downtime');
  assert.equal(e.audience, 'both');
  assert.equal(e.group, 'prep');
  assert.equal(e.gating, 'player-access');
  assert.ok(Number.isFinite(e.gmOrder));
  await e.open();
  assert.equal(opened, 1);
});

test('a refusal from open() goes to onError instead of escaping the dock click', async () => {
  const seen = [];
  await dockEntry({open: () => { throw new Error('hidden'); }, onError: err => seen.push(err.message)}).open();
  assert.deepEqual(seen, ['hidden']);
});

test('registering is skipped without a Dock or with another contract, and never throws', () => {
  assert.equal(registerWithDock({dockApi: undefined, open() {}}), false);
  assert.equal(registerWithDock({dockApi: {contract: 'ag-dock/2', register() { throw new Error('no'); }}, open() {}}), false);
  assert.equal(registerWithDock({dockApi: {contract: DOCK_CONTRACT, register() { throw new Error('bad entry'); }}, open() {}}), false);
});

test('registering hands the Dock the entry', () => {
  const got = [];
  assert.equal(registerWithDock({dockApi: {contract: DOCK_CONTRACT, register: e => got.push(e)}, open() {}}), true);
  assert.equal(got.length, 1);
  assert.equal(got[0].audience, 'both');
});

test('the entry passes the Dock\'s own validator when it is checked out beside it', async () => {
  let validateEntry;
  try { ({validateEntry} = await import('../../ashen-gate-dock/scripts/registry.js')); } catch { return; }
  const v = validateEntry(dockEntry({open() {}}));
  assert.equal(v.audience, 'both'); assert.equal(v.group, 'prep'); assert.equal(v.icon, 'fa-solid fa-campground');
});

test('the Camp entry opens the camp, for the GM and players, and is registered beside Downtime', async () => {
  const {dockCampEntry} = await import('../scripts/dock-entry.mjs');
  let n = 0;
  const e = dockCampEntry({openCamp: () => { n++; }});
  assert.equal(e.id, 'downtime-camp'); assert.equal(e.audience, 'both'); assert.equal(e.gating, 'player-access');
  await e.open(); assert.equal(n, 1);
  const got = [];
  assert.equal(registerWithDock({dockApi: {contract: DOCK_CONTRACT, register: x => got.push(x.id)}, open() {}, openCamp() {}}), true);
  assert.deepEqual(got, ['downtime', 'downtime-camp']);
});
