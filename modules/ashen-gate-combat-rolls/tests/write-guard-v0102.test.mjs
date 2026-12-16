// 0.10.2 Write guard and socket limits. Mocked Foundry: proves the budget, the per-sender request limit, the size check, that the Action marker is
// written once per round, and that every world write in the module's scripts goes through guardedWrite. Not the live Forge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createBudget, createRequestLimiter, socketMessageFits, WRITE_LIMIT} from '../scripts/write-guard-core.mjs';

test('the budget allows the limit, then trips once and refuses for the cool-down', () => {
  let t = 0, trips = 0;
  const b = createBudget({limit: 3, windowMs: 1000, cooldownMs: 5000, now: () => t, onTrip: () => trips++});
  assert.deepEqual([b.allow(), b.allow(), b.allow()], [true, true, true]);
  assert.equal(b.allow(), false, 'the fourth write in the window is refused');
  assert.equal(trips, 1);
  t = 2000; assert.equal(b.allow(), false, 'still cooling down after the window');
  assert.equal(trips, 1, 'one notice per trip');
  t = 5001; assert.equal(b.allow(), true, 'allowed again after the cool-down');
});
test('writes spread out over time never trip the budget', () => {
  let t = 0, trips = 0;
  const b = createBudget({limit: 3, windowMs: 1000, now: () => t, onTrip: () => trips++});
  for (let i = 0; i < 50; i++) { t += 400; assert.equal(b.allow(), true); }
  assert.equal(trips, 0);
});
test('normal play fits the default budget: a dozen writes in a burst are fine', () => {
  const b = createBudget();
  for (let i = 0; i < 12; i++) assert.equal(b.allow(), true);
  assert.ok(WRITE_LIMIT >= 20);
});
test('the request limiter counts each sender on its own', () => {
  let t = 0;
  const r = createRequestLimiter({limit: 2, windowMs: 1000, now: () => t});
  assert.equal(r.allow('p1'), true); assert.equal(r.allow('p1'), true); assert.equal(r.allow('p1'), false);
  assert.equal(r.allow('p2'), true, 'another player is not affected');
  t = 1000; assert.equal(r.allow('p1'), true, 'the window moves on');
});
test('socket messages: plain small objects pass; oversized, circular and non-objects are refused', () => {
  assert.equal(socketMessageFits({type: 'reveal-ac', messageId: 'm1'}), true);
  assert.equal(socketMessageFits({type: 'x', blob: 'a'.repeat(9000)}), false);
  const loop = {type: 'x'}; loop.self = loop;
  assert.equal(socketMessageFits(loop), false);
  assert.equal(socketMessageFits('text'), false); assert.equal(socketMessageFits([1]), false); assert.equal(socketMessageFits(null), false);
});
test('every world write in the scripts goes through guardedWrite', () => {
  const dir = new URL('../scripts/', import.meta.url);
  const write = /(?:\.(?:update|delete|setFlag|unsetFlag)\(|ChatMessage\.create\(|ActiveEffect\.implementation\.create\(|(?:create|update|delete)EmbeddedDocuments\(|_applyEffectToActor\()/;
  const bad = [];
  // ag-*.mjs is the shared UI kit, which never writes documents.
  for (const f of readdirSync(dir).filter(n => n.endsWith('.mjs') && !n.startsWith('ag-'))) {
    readFileSync(new URL(f, dir), 'utf8').split('\n').forEach((line, i) => {
      const code = line.replace(/\/\/.*$/, '');
      if (!write.test(code) || /guardedWrite\(/.test(code)) return;
      if (/\b(?:listeners|state|posted|pendingRequests|set|map|bySender|memory|prev|focusTimers|times|TOGGLES)\.delete\(/.test(code)) return; // Map/Set, not documents
      if (/^\s*(?:\*|\/\*)/.test(line)) return; // comments
      bad.push(`${f}:${i + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(bad, []);
});

/* The Action marker: written once per combat round. */
const ID = 'ashen-gate-combat-rolls';
test('the Action marker is written once per round, not on every use', async () => {
  const combat = {id: 'c1', round: 2, started: true};
  globalThis.game = {combat, user: {isGM: false}};
  const writes = [];
  const actor = {flags: {}, async update(u) { writes.push(u); this.flags = {[ID]: {actionUsed: u[`flags.${ID}.actionUsed`]}}; }};
  const R = await import('../scripts/reveal.mjs');
  const W = await import('../scripts/write-guard.mjs'); W.resetWriteGuardForTests();
  assert.equal(await R.markActionUsed(actor), true);
  assert.equal(await R.markActionUsed(actor), true);
  assert.equal(writes.length, 1, 'the second use in the same round writes nothing');
  combat.round = 3;
  await R.markActionUsed(actor);
  assert.equal(writes.length, 2, 'a new round writes again');
});
test('once tripped, guardedWrite skips the write and the module says so once', async () => {
  const errors = [];
  globalThis.ui = {notifications: {error: m => errors.push(m)}};
  const origErr = console.error, origWarn = console.warn; console.error = () => {}; console.warn = () => {};
  try {
    const W = await import('../scripts/write-guard.mjs');
    W.resetWriteGuardForTests({limit: 2, windowMs: 10000, cooldownMs: 60000});
    let ran = 0;
    for (let i = 0; i < 5; i++) await W.guardedWrite('test', async () => { ran++; });
    assert.equal(ran, 2);
    assert.equal(errors.length, 1);
    assert.equal(W.writesPaused(), true);
    W.resetWriteGuardForTests();
  } finally { console.error = origErr; console.warn = origWarn; }
});
