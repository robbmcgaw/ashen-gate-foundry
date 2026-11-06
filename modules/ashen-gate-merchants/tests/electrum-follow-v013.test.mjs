// 0.1.3 Use electrum: Utilities' switch first, else the Party Fund's (trade api), else Merchants' own setting. Mocked Foundry; no saved value changes.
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
test('Utilities still wins when both are there', () => {
  const g = world({utilities: {on: true}, fund: {on: false}});
  assert.equal(electrumFollows(g), 'utilities'); assert.equal(electrumOn(g), true);
});
test('an inactive Party Fund, another contract or one without the function is not followed', () => {
  assert.equal(partyFundElectrum(world({fund: {on: true, active: false}})), null);
  assert.equal(partyFundElectrum(world({fund: {on: true, contract: 'other/1'}})), null);
  assert.equal(partyFundElectrum(world({fund: {on: true, fn: false}, own: true})), null);
  assert.equal(electrumOn(world({fund: {on: true, fn: false}, own: true})), true);
});
