// 0.51.0: the stash moved to Ashen Gate | Party Fund. Utilities keeps a thin DEPRECATED shim for its former stash, embed, currency, gold, awardGold
// and undoGoldAward api groups that forwards to Party Fund's api at call time, and says in GM Setup when Party Fund is missing or too old.
// Mocked Foundry globals: proves the forwarding and the gates, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {installPartyShim, fundNotice, fundActive, fundApi, FUND_ID, SHIM_NOTE} from '../scripts/party-shim.mjs';

const modules = new Map();
const calls = [];
const rec = name => (...args) => { calls.push([name, ...args]); return `${name}-result`; };
const fundModule = (api, active = true) => modules.set(FUND_ID, {id: FUND_ID, active, api});
const goodApi = () => ({
  stash: Object.fromEntries(['isEnabled', 'setEnabled', 'isVoteRequired', 'setVoteRequired', 'history', 'clearHistory', 'open', 'deposit', 'withdraw', 'deleteItem', 'listItems'].map(n => [n, rec(`stash.${n}`)])),
  embed: {modes: ['fund', 'stash'], mount: (el, o) => { calls.push(['embed.mount', el, o]); return {unmount() {}, refresh() {}}; }},
  currency: Object.fromEntries(['electrumEnabled', 'setElectrumEnabled', 'coins'].map(n => [n, rec(`currency.${n}`)])),
  gold: Object.fromEntries(['award', 'undo', 'defaultRecipients', 'openDialog'].map(n => [n, rec(`gold.${n}`)]))
});
const hooks = () => { const on = new Map(), fired = []; return {on: (k, fn) => on.set(k, fn), callAll: (k, v) => fired.push([k, v]), on_: on, fired}; };
const g = () => ({modules});

test('with Party Fund missing or inactive nothing is installed and nothing throws', () => {
  modules.clear(); const api = {version: 'x'};
  assert.deepEqual(installPartyShim(api, {game: g(), hooks: hooks()}), []); assert.deepEqual(Object.keys(api), ['version']);
  fundModule(goodApi(), false);
  assert.deepEqual(installPartyShim(api, {game: g(), hooks: hooks()}), []); assert.equal(fundActive(g()), false); assert.equal(fundApi(g()), null);
  assert.deepEqual(installPartyShim(null, {game: g()}), []);
});
test('with Party Fund active the six deprecated groups exist and forward each call, at call time, to its api', () => {
  modules.clear(); fundModule(goodApi()); calls.length = 0;
  const api = {}, h = hooks();
  assert.deepEqual(installPartyShim(api, {game: g(), hooks: h}), ['stash', 'embed', 'currency', 'gold', 'awardGold', 'undoGoldAward']);
  for (const k of ['stash', 'embed', 'currency', 'gold']) { assert.equal(api[k].deprecated, true, k); assert.equal(api[k].note, SHIM_NOTE); }
  assert.deepEqual([api.stash.contract, api.embed.contract, api.currency.contract, api.gold.contract], ['ag-utilities-stash/1', 'ag-utilities-embed/1', 'ag-utilities-currency/1', 'ag-utilities-gold/1']);
  assert.equal(api.stash.listItems(), 'stash.listItems-result'); assert.equal(api.stash.deposit('Actor.a.Item.b'), 'stash.deposit-result');
  assert.equal(api.stash.deleteItem('i1', 2), 'stash.deleteItem-result');
  assert.deepEqual(calls.filter(c => c[0] === 'stash.deleteItem'), [['stash.deleteItem', 'i1', 2]]);
  assert.equal(api.currency.electrumEnabled(), 'currency.electrumEnabled-result'); assert.equal(api.currency.hook, 'ashen-gate-utilities.electrumChanged');
  assert.equal(api.awardGold({amount: 5}), 'gold.award-result'); assert.equal(api.undoGoldAward('e1'), 'gold.undo-result'); assert.equal(api.gold.award, api.awardGold);
  assert.equal(api.embed.modes.join(), 'stash', 'the old embed had one mode');
  const el = {}; api.embed.mount(el, {actorId: 'a'}); api.embed.mount(el, {actorId: 'a', mode: 'fund'});
  assert.deepEqual(calls.filter(c => c[0] === 'embed.mount').map(c => c[2]), [{actorId: 'a', mode: 'stash'}, {actorId: 'a', mode: 'stash'}], 'always the stash view, as before');
  // looked up when called, not when installed: swapping Party Fund's api changes what answers
  fundModule({stash: {isEnabled: () => 'second'}}); assert.equal(api.stash.isEnabled(), 'second');
});
test('the shim has no logic or state of its own: no writes, and a missing, old or waiting Party Fund gives one clear line', () => {
  modules.clear(); fundModule(goodApi()); const api = {}; installPartyShim(api, {game: g(), hooks: hooks()});
  globalThis.game = g(); // fundApi/forward read the live game at call time
  try {
    fundModule(undefined); assert.throws(() => api.stash.listItems(), /Party Fund's now.*0\.3\.0/);
    fundModule({waiting: true, contract: 'ag-party-fund/0.1'}); assert.throws(() => api.gold.award({}), /Install and enable/); assert.throws(() => api.embed.mount({}), /Install and enable/);
    fundModule(goodApi(), false); assert.throws(() => api.currency.coins(), /Install and enable/);
    modules.delete(FUND_ID); assert.throws(() => api.stash.history(), /Install and enable/);
  } finally { delete globalThis.game; }
});
test('the electrum hook is relayed as Utilities\' own, once, with a boolean', () => {
  modules.clear(); fundModule(goodApi()); const h = hooks();
  installPartyShim({}, {game: g(), hooks: h});
  h.on_.get('ashen-gate-party-fund.electrumChanged')('yes'); h.on_.get('ashen-gate-party-fund.electrumChanged')(true);
  assert.deepEqual(h.fired, [['ashen-gate-utilities.electrumChanged', false], ['ashen-gate-utilities.electrumChanged', true]]);
});
test('GM Setup\'s line: install Party Fund when it is not active, update it when too old, nothing when it holds the stash or is waiting for this update', () => {
  modules.clear(); assert.match(fundNotice(g()), /Install and enable it.*nothing was deleted/);
  fundModule(goodApi(), false); assert.match(fundNotice(g()), /Install and enable it/);
  fundModule({contract: 'ag-party-fund/0.1', purse: {}}); assert.match(fundNotice(g()), /too old.*update it to 0\.3\.0 or later/);
  fundModule(goodApi()); assert.equal(fundNotice(g()), null);
  fundModule({waiting: true}); assert.equal(fundNotice(g()), null);
  assert.match(fundNotice({modules: {get() { throw Error('no modules'); }}}), /Install and enable/, 'never throws');
});
