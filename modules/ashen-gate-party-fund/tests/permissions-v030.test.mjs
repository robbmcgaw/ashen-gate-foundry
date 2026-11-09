// 0.3.0 Permissions are enforced in the API and the GM client, not just hidden: GM-only switches, history clears, creation and gold; Delete needs the
// GM or a player with Player Access, the stash on and a character they own (re-checked on the GM client for the sender); Player Access gates the whole
// window; the tabs are the same every time for a role and an off part is an empty state, never a leak. Mocked Foundry: logic and markup, not the live UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {buildWorld, gm, alice, bob} from './helpers/world.mjs';

const w = buildWorld();
await import('../scripts/main.mjs');
const api = w.boot();
const {as, wren, stash, sent} = w;
const rope = stash.items.add({id: 'rope', name: '[TEST] Rope', type: 'loot', img: 'rope.webp', system: {quantity: 3, container: null}});
const set = (k, v) => game.settings.set(ID, k, v);
const tabsOf = html => [...html.matchAll(/role="tab" id="agpf-tab-([a-z]+)"/g)].map(m => m[1]);

test('every switch, clear, creation and award is GM only in the API itself, and a refused call changes nothing', async () => {
  const before = JSON.stringify([...w.settings].map(([k, v]) => [k, v.value]));
  await as(alice, async () => {
    await assert.rejects(api.stash.setEnabled(true), /GM only/); await assert.rejects(api.stash.setVoteRequired(false), /GM only/);
    await assert.rejects(api.stash.clearHistory(), /GM only/); await assert.rejects(api.stash.create(), /GM only/);
    await assert.rejects(api.gold.award({amount: 5, actorIds: ['pcA']}), /GM only/); await assert.rejects(api.gold.undo('x'), /GM only/);
    assert.throws(() => api.gold.defaultRecipients(), /GM only/); await assert.rejects(api.gold.openDialog(), /GM only/);
    await assert.rejects(api.currency.setElectrumEnabled(true), /GM only/); await assert.rejects(api.purse.setEnabled(true), /GM only/);
    await assert.rejects(api.purse.setVoteRequired(false), /GM only/); await assert.rejects(api.purse.adjust({coin: 'gp', op: 'add', amount: 1}), /GM only/);
    await assert.rejects(api.playerAccess.setEnabled(true), /GM only/); assert.throws(() => api.legacy.preview(), /GM only/);
  });
  assert.equal(JSON.stringify([...w.settings].map(([k, v]) => [k, v.value])), before, 'no setting changed');
  assert.equal(w.updates.length, 0, 'no document changed');
});

test('a GM changes them, and the stash switch also sets the Actor\'s default permission (Observer, never edit)', async () => {
  await api.stash.setEnabled(true); assert.equal(stash.ownership.default, 2); assert.equal(api.stash.isEnabled(), true);
  await api.stash.setEnabled(false); assert.equal(stash.ownership.default, 0); await api.stash.setEnabled(true);
  await assert.rejects(api.stash.setEnabled('yes'), /Boolean required/); await assert.rejects(api.stash.setVoteRequired(1), /Boolean required/);
});

test('Delete: Player Access, the stash on and a character the player owns are all needed; the GM client re-checks the sender', async () => {
  await set('playerAccessEnabled', false);
  await as(alice, () => assert.rejects(api.stash.deleteItem('rope', 1), /hidden/));
  await set('playerAccessEnabled', true); await api.stash.setEnabled(false);
  await as(alice, () => assert.rejects(api.stash.deleteItem('rope', 1), /turned the stash off/));
  await api.stash.setEnabled(true);
  const carol = {id: 'carol', name: 'Carol', isGM: false, active: true}; w.users.push(carol);
  await as(carol, () => assert.rejects(api.stash.deleteItem('rope', 1), /need a character you own/));
  assert.equal(rope.system.quantity, 3, 'nothing was deleted by a refused call');
  // a forged socket request: the sender must be the claimed user, and the GM client checks ownership itself
  sent.length = 0;
  await as(gm, async () => {
    await w.socket({type: 'stash-delete', requestId: 'f1', userId: 'alice', itemId: 'rope', quantity: 1}, 'bob'); await w.tick();
    assert.equal(sent.find(m => m.requestId === 'f1').ok, false); assert.match(sent.find(m => m.requestId === 'f1').message, /sender mismatch/);
    await w.socket({type: 'stash-delete', requestId: 'f2', userId: 'carol', itemId: 'rope', quantity: 1}, 'carol'); await w.tick();
    assert.match(sent.find(m => m.requestId === 'f2').message, /need a character you own/);
    await w.socket({type: 'stash-delete', requestId: 'f3', userId: 'alice', itemId: 'rope', quantity: 1}, 'alice'); await w.tick();
    assert.equal(sent.find(m => m.requestId === 'f3').ok, true);
  });
  assert.equal(rope.system.quantity, 2); w.users.pop();
  await as(gm, async () => { await api.stash.deleteItem('rope'); });
  assert.equal(stash.items.get('rope'), undefined, 'the GM deletes without owning anything');
});

test('Player Access gates the whole window; a player with it gets the same three tabs every time, off parts as empty states, and the GM adds GM Setup last', async () => {
  await set('playerAccessEnabled', false);
  await as(alice, () => assert.rejects(api.open(), /hidden/));
  await set('playerAccessEnabled', true); await set('fundEnabled', false); await api.stash.setEnabled(false);
  const html = await as(alice, async () => { const app = await api.open(); app.tab = 'items'; return app._renderHTML(); });
  assert.deepEqual(tabsOf(html), ['purse', 'items', 'history']);
  assert.match(html, /The stash is off/); assert.doesNotMatch(html, /\[TEST\] Rope|data-action="stash-|gold-award|purse-adjust|data-tab="setup"|ag-tab--gm/);
  for (const [tab, text] of [['purse', /The purse is off/], ['history', /History is off/]]) {
    const h = await as(alice, async () => { const app = await api.open(); app.tab = tab; return app._renderHTML(); });
    assert.deepEqual(tabsOf(h), ['purse', 'items', 'history'], 'the same tabs'); assert.match(h, text); assert.doesNotMatch(h, /data-action="(purse|stash|gold)-/);
  }
  await set('fundEnabled', true); await api.stash.setEnabled(true);
  const gmHtml = await as(gm, async () => { const app = await api.open(); app.tab = 'items'; return app._renderHTML(); });
  assert.deepEqual(tabsOf(gmHtml), ['purse', 'items', 'history', 'setup']); assert.match(gmHtml, /data-tab="setup"[^>]*class="[^"]*ag-tab--gm/);
});

test('History: a player reads only what each source lets them, never GM-only gold awards or other characters\' coin totals', async () => {
  await api.stash.setEnabled(true); await set('fundEnabled', true);
  await as(gm, async () => {
    await api.gold.award({amount: 7, actorIds: ['pcA'], reason: 'secret', public: false});
    await api.gold.award({amount: 3, actorIds: ['pcA'], reason: 'shown', public: true});
    await api.purse.adjust({coin: 'gp', op: 'add', amount: 2, reason: 'gm only note'});
  });
  const playerHtml = await as(alice, async () => { const app = await api.open(); app.tab = 'history'; return app._renderHTML(); });
  assert.match(playerHtml, /awarded 3 gp each/); assert.doesNotMatch(playerHtml, /awarded 7 gp each|secret/);
  assert.doesNotMatch(playerHtml, /data-action="(gold-undo|purse-undo|fund-log-clear|stash-history-clear)"/);
  const mine = await as(alice, () => api.stash.history());
  assert.deepEqual(mine.filter(h => h.kind === 'gold-award').map(h => h.share), [3], 'the API gives the same view');
  assert.ok(mine.every(h => !h.undo?.length), 'no undo detail');
  assert.ok((await as(gm, () => api.stash.history())).filter(h => h.kind === 'gold-award').length === 2, 'the GM sees all of it');
  const gmHtml = await as(gm, async () => { const app = await api.open(); app.tab = 'history'; return app._renderHTML(); });
  assert.match(gmHtml, /data-action="gold-undo"/); assert.match(gmHtml, /data-action="fund-log-clear"/); assert.match(gmHtml, /data-action="stash-history-clear"/);
});
