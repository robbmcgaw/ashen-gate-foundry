/** 0.76.5: the Party Fund card has its own visibility part and Party Fund's own Player Access; no second purse line; electrum wording
 *  names the module that supplies the purse (mocked Foundry; logic only). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {partyStashHtml, purseConvertPlace, panelState, PANELS} from '../scripts/partners.mjs';
import {PARTS, canSee} from '../scripts/visibility.mjs';
import {PARTNER_MODULES} from '../scripts/help.mjs';

const access = on => ({getState: () => ({contract: 'ag-player-access/1', playerAccessEnabled: on})});
const util = (extra = {}) => ({active: true, api: {playerAccess: access(true), stash: {isEnabled: () => true, listItems: () => []}, ...extra}});
const fund = (on = true, ep = 0) => ({active: true, api: {playerAccess: access(on), purse: {totals: () => ({pp: 0, gp: 7, ep, sp: 0, cp: 0})}, open() {}}});
const count = (s, re) => (s.match(re) ?? []).length;

test('the part exists, belongs to Party Fund and the Hub lists the module in About', () => {
  const part = PARTS.find(p => p.key === 'partyFund');
  assert.equal(part.partner, 'ashen-gate-party-fund');
  assert.ok(PARTNER_MODULES.includes('ashen-gate-party-fund'));
});

test('a player: the Party Fund card follows Party Fund\'s Player Access and its own switch; the stash is unaffected', () => {
  const mods = on => ({'ashen-gate-utilities': util(), 'ashen-gate-party-fund': fund(on)});
  installGlobals({user: users.observer, modules: mods(true)});
  assert.equal(canSee('partyFund'), true);
  assert.match(partyStashHtml(makeActor()), /data-partner="ashen-gate-party-fund"/);
  installGlobals({user: users.observer, modules: mods(false)});
  assert.equal(canSee('partyFund'), false);
  let html = partyStashHtml(makeActor());
  assert.doesNotMatch(html, /data-partner="ashen-gate-party-fund"/); assert.match(html, /data-partner="ashen-gate-utilities"/);
  installGlobals({user: users.observer, modules: mods(true), settings: {playerVisibility: {partyFund: false}}});
  html = partyStashHtml(makeActor());
  assert.doesNotMatch(html, /data-partner="ashen-gate-party-fund"/); assert.match(html, /data-partner="ashen-gate-utilities"/);
  installGlobals({user: users.observer, modules: mods(true), settings: {playerVisibility: {partyStash: false}}});
  html = partyStashHtml(makeActor());
  assert.match(html, /data-partner="ashen-gate-party-fund"/); assert.doesNotMatch(html, /data-partner="ashen-gate-utilities"/, 'the stash switch no longer hides the fund');
});

test('the GM always sees the Party Fund card, with a badge when it is hidden from players', () => {
  installGlobals({user: users.gm, modules: {'ashen-gate-utilities': util(), 'ashen-gate-party-fund': fund(false)}, settings: {playerVisibility: {partyFund: false}}});
  const html = partyStashHtml(makeActor());
  assert.match(html, /data-partner="ashen-gate-party-fund"/); assert.match(html, /Hidden from players/);
});

test('no second purse line while Party Fund is active (fallback stash summary)', () => {
  installGlobals({user: users.owner, modules: {'ashen-gate-utilities': util(), 'ashen-gate-party-fund': fund()}});
  assert.equal(count(partyStashHtml(makeActor()), /7 gp<\/span>/g), 1);
  // Utilities up to 0.48.1 alone: the one purse line stays in the stash card.
  installGlobals({user: users.owner, modules: {'ashen-gate-utilities': util({purse: {totals: () => ({pp: 0, gp: 42, ep: 0, sp: 0, cp: 0})}})}});
  assert.equal(count(partyStashHtml(makeActor()), /42 gp<\/span>/g), 1);
});

test('electrum note names the module that supplies the purse', () => {
  const cur = {electrumEnabled: () => false, coins: () => ['cp', 'sp', 'gp', 'pp']};
  installGlobals({user: users.owner, modules: {'ashen-gate-utilities': util({currency: cur}), 'ashen-gate-party-fund': fund(true, 6)}});
  assert.equal(purseConvertPlace(), 'the Party Fund');
  assert.match(partyStashHtml(makeActor()), /convert it in the Party Fund/);
  installGlobals({user: users.owner, modules: {'ashen-gate-utilities': util({currency: cur, purse: {totals: () => ({pp: 0, gp: 1, ep: 6, sp: 0, cp: 0})}})}});
  assert.equal(purseConvertPlace(), 'Utilities');
  const html = panelState(PANELS.find(p => p.id === 'ashen-gate-utilities'), makeActor()).html;
  assert.match(html, /convert it in Utilities/);
});
