// 0.1.2 The embed names the Party Fund (not Merchants) when a player has no access. Mocked Foundry globals: proves the markup, not the live UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';

const player = {id: 'p1', isGM: false, active: true};
globalThis.HTMLElement = class {};
globalThis.game = {user: player, users: [player], actors: [], modules: new Map(), settings: {settings: {has: () => false}, get: (ns, k) => (ns === ID && k === 'playerAccessEnabled' ? false : undefined)}};
globalThis.ui = {notifications: {info() {}, error() {}, warn() {}}};
const {embedHTML} = await import('../scripts/embed.mjs');

test('a player without Player Access reads "Party Fund is hidden by the GM", never "Merchants"', () => {
  const html = embedHTML({});
  assert.match(html, /Party Fund unavailable/);
  assert.match(html, /Party Fund is hidden by the GM for now\./);
  assert.doesNotMatch(html, /Merchants/);
});
