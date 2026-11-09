// 0.3.0 Adopting the stash from Utilities, in every update order: Utilities 0.50.x still running the stash (Party Fund waits, no Dock entry, nothing written),
// Utilities already updated (one GM client copies its stash history and settings once, id-matched, re-runnable, nothing deleted or rewritten there, no
// Actor written), Utilities missing (nothing to adopt, nothing throws). Mocked Foundry: proves the logic and the failure modes, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {DOCK_ENTRIES} from '../scripts/dock-entries.mjs';
import {buildWorld, LEGACY, gm, alice} from './helpers/world.mjs';

let n = 0;
const legacyHistory = () => [
  {id: 'h1', kind: 'deposit', approval: 'not-required', userName: 'Alice', itemName: '[TEST] Rope', quantity: 2, realTime: 100},
  {id: 'h2', kind: 'withdraw', approval: 'accepted', moved: true, userName: 'Bob', itemName: '[TEST] Lamp', quantity: 1, realTime: 200},
  {id: 'h3', kind: 'gold-award', approval: 'gm', userName: 'GM', amount: 5, mode: 'each', share: 5, coin: 'gp', recipients: [{actorId: 'pcA', actorName: '[TEST] Wren', before: 1, added: 5, after: 6}], undo: [], realTime: 300},
  {id: 'p1', kind: 'purse-take', approval: 'accepted', moved: true, userName: 'Alice', coin: 'gp', amount: 1, realTime: 150},
  {id: 'p2', kind: 'shop-sale', payTo: 'purse', userName: 'GM', realTime: 250}
];
const legacyStored = (extra = {}) => ({[`${LEGACY}.stashHistory`]: legacyHistory(), [`${LEGACY}.stashEnabled`]: true, [`${LEGACY}.stashVoteRequired`]: false, [`${LEGACY}.electrumEnabled`]: true,
  [`${LEGACY}.playerAccessEnabled`]: true, [`${LEGACY}.features`]: {stashFund: true}, ...extra});
async function scenario(opts) {
  const w = buildWorld(opts);
  const snapshot = () => JSON.stringify([...w.stored].filter(([k]) => k.startsWith(`${LEGACY}.`)));
  const before = snapshot(), actorsBefore = JSON.stringify([w.stash.flags, w.stash.ownership, [...w.stash.items].length]);
  await import(`../scripts/main.mjs?run=${++n}`);
  const dockReady = w.handlers.on.get('ag-dock.ready');
  const api = w.boot();
  await w.tick(30);
  const dock = {contract: 'ag-dock/1', registered: [], register(e) { this.registered.push(e.id); }};
  dockReady?.(dock); dockReady?.(dock);
  return {w, api, dock, unchanged: () => snapshot() === before, actorUntouched: () => JSON.stringify([w.stash.flags, w.stash.ownership, [...w.stash.items].length]) === actorsBefore};
}
const warn = w => w.hookCalls.filter(c => c[0] === 'warn').map(c => c[1]);

test('Utilities 0.50.x still runs the stash: the Party Fund waits, adopts nothing, writes nothing, takes no socket or hook, and adds no second Dock button', async () => {
  const s = await scenario({legacyRegistered: [`${LEGACY}.stashEnabled`], legacyStored: legacyStored(), modules: [[LEGACY, {id: LEGACY, active: true}]]});
  assert.deepEqual(Object.keys(s.api).sort(), ['contract', 'version', 'waiting']); assert.equal(s.api.waiting, true);
  assert.deepEqual(s.dock.registered, [], 'the Utilities button is the only party button until Utilities is updated');
  assert.equal(warn(s.w).length, 1); assert.match(warn(s.w)[0], /waiting.*update Ashen Gate \| Utilities to 0\.51\.0/);
  assert.equal(game.settings.get(ID, 'stashAdoption').done ?? false, false, 'nothing adopted yet');
  assert.equal(s.w.sent.length, 0); assert.equal(s.w.handlers.on.size <= 1, true, 'only the Dock listener; no item, sheet-drop or user hooks');
  assert.equal(s.unchanged(), true); assert.equal(s.actorUntouched(), true); assert.equal(s.w.updates.length, 0);
});

test('Utilities already updated: one GM client adopts the stash history and settings once; Utilities\' data and the stash character are untouched', async () => {
  const s = await scenario({legacyStored: legacyStored(), modules: [[LEGACY, {id: LEGACY, active: true}]]});
  assert.equal(game.settings.get(ID, 'stashAdoption').done, true);
  assert.deepEqual(game.settings.get(ID, 'stashHistory').map(h => h.id), ['h1', 'h2', 'h3'], 'item moves and the gold award, oldest first');
  assert.deepEqual(game.settings.get(ID, 'fundLog').map(h => h.id), ['p1', 'p2'], 'the purse entries go to the coin log');
  assert.deepEqual([game.settings.get(ID, 'stashEnabled'), game.settings.get(ID, 'stashVoteRequired'), game.settings.get(ID, 'electrumEnabled'), game.settings.get(ID, 'playerAccessEnabled')], [true, false, true, true]);
  assert.equal(s.unchanged(), true, 'Utilities\' saved values are exactly as they were'); assert.equal(s.actorUntouched(), true, 'the stash character: flags, permission and items'); assert.equal(s.w.updates.length, 0, 'no Actor was updated');
  assert.deepEqual(s.dock.registered, ['party-fund'], 'one party button, registered once');
  assert.equal(s.api.stash.isEnabled(), true); assert.equal(typeof s.api.stash.deposit, 'function'); assert.equal(s.api.waiting, undefined);
  // the legacy flag alone identifies the stash; the GM sees the adopted history
  assert.equal((await s.w.as(gm, () => s.api.stash.history())).length, 3);
});

test('adoption is re-runnable: nothing is added twice, a later choice is never overwritten, and a new Utilities entry is picked up by the GM\'s copy', async () => {
  const s = await scenario({legacyStored: legacyStored(), modules: [[LEGACY, {id: LEGACY, active: true}]]});
  assert.equal((await s.api.legacy.run()).nothing, true);
  await game.settings.set(ID, 'electrumEnabled', false); await game.settings.set(ID, 'stashVoteRequired', true);
  const log = structuredClone(game.settings.get(ID, 'stashHistory')); log[0].note = 'edited here'; await game.settings.set(ID, 'stashHistory', log);
  const again = await s.api.legacy.run(); assert.equal(again.nothing, true);
  assert.deepEqual([game.settings.get(ID, 'electrumEnabled'), game.settings.get(ID, 'stashVoteRequired'), game.settings.get(ID, 'stashHistory')[0].note], [false, true, 'edited here']);
  s.w.stored.set(`${LEGACY}.stashHistory`, [...legacyHistory(), {id: 'h4', kind: 'delete', approval: 'gm', userName: 'GM', itemName: '[TEST] Oil', quantity: 1, realTime: 400}]);
  assert.match((await s.api.legacy.preview()).summary, /1 stash history entry/);
  await s.api.legacy.run(); assert.deepEqual(game.settings.get(ID, 'stashHistory').map(h => h.id), ['h1', 'h2', 'h3', 'h4']);
  assert.equal(s.unchanged(), false, 'the test changed the stored list itself; Party Fund never did'); s.w.stored.set(`${LEGACY}.stashHistory`, legacyHistory());
  // a second start of the world does not adopt again
  s.w.handlers.once.get('ready')(); await s.w.tick(30);
  assert.equal(game.settings.get(ID, 'stashHistory').length, 4);
});

test('a player client never adopts or writes; only the first active GM does', async () => {
  const w = buildWorld({legacyStored: legacyStored()}); w.users.push({id: 'agm', name: 'Earlier GM', isGM: true, active: true});
  game.user = alice; await import(`../scripts/main.mjs?run=${++n}`); w.boot(); await w.tick(30);
  assert.equal(game.settings.get(ID, 'stashAdoption').done ?? false, false); assert.deepEqual(game.settings.get(ID, 'stashHistory'), []);
  game.user = gm; w.handlers.once.get('ready')(); await w.tick(30);
  assert.equal(game.settings.get(ID, 'stashAdoption').done ?? false, false, 'not the first active GM (agm sorts before gm): that client adopts');
  game.user = w.users.find(u => u.id === 'agm'); w.handlers.once.get('ready')(); await w.tick(30);
  assert.equal(game.settings.get(ID, 'stashAdoption').done, true);
});

test('Utilities\' stash feature switched off: the stash starts off for players here too, and the GM still has the Items tab', async () => {
  const s = await scenario({legacyStored: legacyStored({[`${LEGACY}.features`]: {stashFund: false}}), modules: [[LEGACY, {id: LEGACY, active: true}]], legacyRegistered: [`${LEGACY}.stashEnabled`]});
  assert.equal(s.api.waiting, undefined, 'a Utilities whose stash is off serves nothing, so the Party Fund does not wait');
  assert.equal(game.settings.get(ID, 'stashEnabled'), false);
  const html = await s.w.as(gm, async () => { const app = await s.api.open(); app.tab = 'items'; return app._renderHTML(); });
  assert.match(html, /\[?Party\]?|Stash off for players/);
});

test('no Utilities at all: nothing to adopt, nothing throws, the marker is set and the module just works', async () => {
  const s = await scenario({});
  assert.equal(game.settings.get(ID, 'stashAdoption').done, true); assert.deepEqual(game.settings.get(ID, 'stashHistory'), []);
  assert.equal(s.w.hookCalls.some(c => c[0] === 'warn'), false); assert.deepEqual(s.dock.registered, ['party-fund']);
  assert.equal(await s.w.as(gm, () => s.api.stash.listItems()).then(r => r.length), 0);
});

test('Utilities new but Party Fund missing is Utilities\' note (tested there); here the Dock entry is one valid button', () => {
  assert.deepEqual(DOCK_ENTRIES.map(e => e.id), ['party-fund']);
  assert.match(DOCK_ENTRIES[0].tooltip, /purse, stash and history/);
});
