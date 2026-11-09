// With no stash yet there is no purse either: the GM creates the stash right in the Party Fund (window and embed), a player is told to ask.
// There is no Open Utilities… button any more, whatever Utilities offers. Mocked Foundry globals: proves the markup and the gates, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';

const gm = {id: 'g', isGM: true, active: true}, player = {id: 'p1', isGM: false, active: true};
const settings = new Map([[`${ID}.playerAccessEnabled`, true], [`${ID}.fundEnabled`, true], [`${ID}.stashEnabled`, true]]);
const modules = new Map();
const actors = []; actors.get = () => undefined;
globalThis.HTMLElement = class {};
globalThis.game = {user: gm, users: [gm, player], actors, modules, settings: {settings: {has: () => false}, get: (ns, k) => settings.get(`${ns}.${k}`), set: async (ns, k, v) => { settings.set(`${ns}.${k}`, v); }}};
globalThis.ui = {notifications: {info() {}, error() {}, warn() {}}};
const created = [];
globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: {OBSERVER: 2}};
globalThis.Actor = {create: async data => { created.push(data); const a = {id: 'new', ...data, items: [], system: {currency: {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0}}}; actors.push(a); return a; }};
const {embedHTML} = await import('../scripts/embed.mjs');
const {fundBody} = await import('../scripts/fund.mjs');
const {itemsTab} = await import('../scripts/stash-view.mjs');
const {createStash} = await import('../scripts/stash.mjs');
const {stashActor, fundActor} = await import('../scripts/state.mjs');

test('the GM sees Create Stash in the Purse tab, the Items tab and both embeds; no Open Utilities… even when Utilities offers it', () => {
  modules.set('ashen-gate-utilities', {id: 'ashen-gate-utilities', active: true, api: {openTab: async () => {}, canOpenTab: () => true}});
  for (const html of [fundBody({}), itemsTab({}), embedHTML({mode: 'fund'}), embedHTML({mode: 'stash'})]) {
    assert.match(html, /No stash yet/);
    assert.match(html, /data-action="create-stash"[^>]*>[\s\S]*Create Stash/);
    assert.doesNotMatch(html, /open-utilities|Open Utilities/);
  }
});
test('a player is told the GM has not set it up; no button, no error', () => {
  game.user = player;
  try {
    for (const html of [fundBody({}), itemsTab({}), embedHTML({mode: 'fund'}), embedHTML({mode: 'stash'})]) {
      assert.match(html, /No (stash|party purse) yet/); assert.match(html, /Your GM hasn&#39;t set up|Your GM has not set up/);
      assert.doesNotMatch(html, /create-stash|open-utilities/);
    }
  } finally { game.user = gm; }
});
test('Create Stash is GM only, makes one NPC Actor with this module\'s marker, and refuses a second', async () => {
  game.user = player; await assert.rejects(createStash(), /GM only/); assert.equal(created.length, 0); game.user = gm;
  const a = await createStash();
  assert.deepEqual([a.name, a.type, a.flags[ID].partyStash, a.ownership.default], ['Party', 'npc', true, 2], 'Observer, because the stash is on for players');
  assert.equal(stashActor().id, 'new'); assert.equal(fundActor().id, 'new', 'the stash is the purse');
  await assert.rejects(createStash(), /already exists/); assert.equal(created.length, 1);
});
test('the stash is found by this module\'s marker or the one Utilities set, this module\'s first; never by name', () => {
  actors.length = 0;
  actors.push({id: 'named', name: 'Party', flags: {}}, {id: 'old', name: 'Old', flags: {'ashen-gate-utilities': {partyStash: true}}});
  assert.equal(stashActor().id, 'old', 'Utilities\' marker is read');
  actors.push({id: 'mine', name: 'Mine', flags: {[ID]: {partyStash: true}}});
  assert.equal(stashActor().id, 'mine', 'this module\'s own marker wins');
  actors.length = 0; assert.equal(stashActor(), null);
});
