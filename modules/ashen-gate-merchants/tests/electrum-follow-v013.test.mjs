// 0.1.3 Use electrum: the Party Fund's switch (trade api) first, else an older Utilities' (0.2.4), else Merchants' own setting. Mocked Foundry; no saved value changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
import {electrumOn, electrumFollows, partyFundElectrum} from '../scripts/electrum.mjs';

const world = ({utilities, fund, own = false} = {}) => ({
  modules: new Map([
    ...(utilities ? [['ashen-gate-utilities', {active: true, api: {currency: {electrumEnabled: () => utilities.on}}}]] : []),
    ...(fund ? [['ashen-gate-party-fund', {active: fund.active ?? true, api: {purse: {trade: {contract: fund.contract ?? 'ag-party-fund-trade/1', ...(fund.fn === false ? {} : {electrumEnabled: () => fund.on})}}}}]] : [])
  ]),
  settings: {get: (ns, k) => (ns === ID && k === 'electrumEnabled' ? own : undefined)}
});

test('with neither partner, Merchants uses its own setting', () => {
  assert.equal(electrumFollows(world()), null);
  assert.equal(electrumOn(world({own: true})), true); assert.equal(electrumOn(world({own: false})), false);
});
test('with the Party Fund active, Merchants follows its switch and ignores its own saved value', () => {
  assert.equal(electrumFollows(world({fund: {on: true}})), 'party-fund');
  assert.equal(electrumOn(world({fund: {on: true}, own: false})), true);
  assert.equal(electrumOn(world({fund: {on: false}, own: true})), false);
});
test('the Party Fund wins when both are there (Utilities\' group is only a forwarding shim since 0.51.0); an older Utilities alone is still followed', () => {
  const g = world({utilities: {on: true}, fund: {on: false}});
  assert.equal(electrumFollows(g), 'party-fund'); assert.equal(electrumOn(g), false);
  const old = world({utilities: {on: true}, own: false});
  assert.equal(electrumFollows(old), 'utilities'); assert.equal(electrumOn(old), true);
  const waiting = { modules: new Map([['ashen-gate-party-fund', {active: true, api: {waiting: true}}], ['ashen-gate-utilities', {active: true, api: {currency: {electrumEnabled: () => true}}}]]), settings: {get: () => false} };
  assert.equal(electrumFollows(waiting), 'utilities', 'a waiting Party Fund offers nothing to follow');
});
test('an inactive Party Fund, another contract or one without the function is not followed', () => {
  assert.equal(partyFundElectrum(world({fund: {on: true, active: false}})), null);
  assert.equal(partyFundElectrum(world({fund: {on: true, contract: 'other/1'}})), null);
  assert.equal(partyFundElectrum(world({fund: {on: true, fn: false}, own: true})), null);
  assert.equal(electrumOn(world({fund: {on: true, fn: false}, own: true})), true);
});
