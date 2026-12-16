// The GM client that answers requests is Foundry's game.users.activeGM (the same client Downtime and the Profession Ledger use),
// with the same rule (role first, then id) when Foundry doesn't offer it; and a timeout never claims nothing happened.
// Mocked Foundry globals: proves the logic only.
import test from 'node:test';
import assert from 'node:assert/strict';

const full = {id: 'zzz', name: 'GM', isGM: true, active: true, role: 4}, assistant = {id: 'aaa', name: 'Assistant', isGM: true, active: true, role: 3};
const player = {id: 'p1', name: 'Pat', isGM: false, active: true, role: 1};
const users = [assistant, full, player]; users.get = id => users.find(u => u.id === id);
globalThis.game = {user: full, users, socket: {emit() {}, on() {}}};
const S = await import('../scripts/socket.mjs');

test('Foundry\'s activeGM decides, even when another GM has a lower id', () => {
  users.activeGM = full;
  game.user = full; assert.equal(S.coordinatorIsMe(), true);
  game.user = assistant; assert.equal(S.coordinatorIsMe(), false);
  users.activeGM = null; game.user = full; assert.equal(S.coordinatorIsMe(), false, 'no active GM: nobody coordinates');
});
test('without activeGM the fallback ranks a full GM before an Assistant GM, then by id', () => {
  delete users.activeGM;
  game.user = full; assert.equal(S.coordinatorIsMe(), true);
  game.user = assistant; assert.equal(S.coordinatorIsMe(), false);
  game.user = player; assert.equal(S.coordinatorIsMe(), false);
  full.active = false; game.user = assistant; assert.equal(S.coordinatorIsMe(), true); full.active = true;
});
test('a timed-out request says the result is unknown, not that nothing changed', async () => {
  game.user = player;
  await assert.rejects(S.requestGM('stash-deposit', {itemUuid: 'x'}, 5), e => !/Nothing was changed/.test(e.message) && /may still go through/.test(e.message) && /before you try again/.test(e.message));
});
