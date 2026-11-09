// 0.2.1 The empty state has an "Open Utilities…" button when Utilities' optional GM-only api.openTab exists and the GM can use it.
// Mocked Foundry globals: proves the markup and the feature detection, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';

const gm = {id: 'g', isGM: true, active: true}, player = {id: 'p1', isGM: false, active: true};
const settings = new Map([[`${ID}.playerAccessEnabled`, true]]);
const modules = new Map();
const actors = []; actors.get = () => undefined;
globalThis.HTMLElement = class {};
globalThis.game = {user: gm, users: [gm, player], actors, modules, settings: {settings: {has: () => false}, get: (ns, k) => settings.get(`${ns}.${k}`)}};
globalThis.ui = {notifications: {info() {}, error() {}, warn() {}}};
const {embedHTML} = await import('../scripts/embed.mjs');
const {fundBody, canOpenUtilities, openUtilities} = await import('../scripts/fund.mjs');
const calls = [];
const withApi = api => modules.set('ashen-gate-utilities', {id: 'ashen-gate-utilities', active: true, api});
const good = () => withApi({openTab: async t => { calls.push(t); return {}; }, canOpenTab: t => game.user.isGM && t === 'inventory'});

test('GM with the Utilities API sees Open Utilities… in the window and the embed empty states', () => {
  good();
  assert.equal(canOpenUtilities(), true);
  for (const html of [fundBody({}), embedHTML({})]) {
    assert.match(html, /No party purse yet/);
    assert.match(html, /data-action="open-utilities"[^>]*>[\s\S]*Open Utilities…/);
  }
});
test('no button, and no error, when Utilities is missing, old, or cannot open the tab', () => {
  modules.clear();
  assert.equal(canOpenUtilities(), false);
  withApi({open() {}});
  withApi({openTab: async () => {}, canOpenTab: () => false});
  withApi({openTab: async () => {}, canOpenTab: () => { throw Error('boom'); }});
  for (const api of [undefined, {open() {}}, {openTab: async () => {}, canOpenTab: () => false}, {openTab: async () => {}, canOpenTab: () => { throw Error('boom'); }}]) {
    api === undefined ? modules.clear() : withApi(api);
    assert.equal(canOpenUtilities(), false);
    assert.doesNotMatch(fundBody({}), /open-utilities/); assert.doesNotMatch(embedHTML({}), /open-utilities/);
    assert.match(fundBody({}), /Create the party stash in Ashen Gate \| Utilities/);
  }
});
test('players never get the button', () => {
  good(); game.user = player;
  try { assert.equal(canOpenUtilities(), false); assert.doesNotMatch(fundBody({}), /open-utilities/); assert.doesNotMatch(embedHTML({}), /open-utilities/); }
  finally { game.user = gm; }
});
test('openUtilities opens the Party Inventory tab through the API', async () => {
  good(); calls.length = 0;
  await openUtilities();
  assert.deepEqual(calls, ['inventory']);
  modules.clear();
  await assert.rejects(openUtilities(), /cannot be opened/);
});
