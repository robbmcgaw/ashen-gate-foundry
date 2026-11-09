/** 0.78.0: the NPC sheet's Shop tab (GM only, Ashen Gate | Merchants feature-detected). Mocked Foundry; logic and markup only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users, FakeActorSheetV2} from './foundry-mock.mjs';
import {createNpcSheetClass, NPC_ACTIONS} from '../scripts/npc-sheet.mjs';
import {npcTabs} from '../scripts/npc-views.mjs';
import {npcAccess} from '../scripts/npc-data.mjs';
import {shopOf} from '../scripts/npc-shop.mjs';

const Sheet = createNpcSheetClass(FakeActorSheetV2);
const merchant = () => { const a = makeActor({perms: {owner: 'OWNER', observer: 'OBSERVER'}, system: {details: {cr: 1}}, items: []}); a.type = 'npc'; a.flags = {}; return a; };
const record = (presented = null) => ({id: 'SHOP-TEST-FORGE', name: '[TEST] Forge Counter', flavour: '[TEST] Nails and hinges.', merchant: {name: '[TEST] Jedri'}, presented,
  summary: {shown: presented ? 'Shown to all players' : 'Not shown to players', place: '[TEST] Town', cash: '20 gp', buys: 'Does not buy from players',
    lines: [{name: '[TEST] Rope', price: '1 gp', stock: '3 left', hidden: false}, {name: '[TEST] Secret Key', price: '5 gp', stock: 'Unlimited', hidden: true}]}});
function withMerchants({shop = record(), user = users.gm, extra = {}} = {}) {
  const seen = [];
  const shops = {forActor: () => shop, edit: id => seen.push(['edit', id]), open: id => seen.push(['open', id]), ...extra};
  installGlobals({user, modules: {'ashen-gate-merchants': {active: true, api: {shops}}}});
  return seen;
}

test('a GM gets a Shop tab for a creature that runs a shop; its facts, items and Edit shop…', async () => {
  withMerchants();
  const actor = merchant();
  assert.ok(npcTabs({actor, access: npcAccess(actor)}).some(t => t.id === 'shop' && t.gmOnly));
  const s = new Sheet({document: actor}); s.tab = 'shop';
  const html = await s._renderHTML();
  assert.match(html, /data-tab="shop"/);
  for (const want of [/\[TEST\] Forge Counter/, /Not shown to players/, /\[TEST\] Jedri/, /Merchant&#39;s coins|Merchant's coins/, /20 gp/, /\[TEST\] Rope/, /3 left/, /Hidden<\/span>/, /Edit shop…/]) assert.match(html, want, String(want));
  assert.doesNotMatch(html, /npc-shop-open/, 'not shown to players: no Open shop');
});

test('Open shop appears while the shop is shown; the buttons call Merchants with the shop id', async () => {
  const seen = withMerchants({shop: record({mode: 'all', userIds: []})});
  const actor = merchant(), s = new Sheet({document: actor}); s.tab = 'shop';
  assert.match(await s._renderHTML(), /npc-shop-open/);
  await NPC_ACTIONS['npc-shop-edit']({document: actor});
  await NPC_ACTIONS['npc-shop-open']({document: actor});
  assert.deepEqual(seen, [['edit', 'SHOP-TEST-FORGE'], ['open', 'SHOP-TEST-FORGE']]);
});

test('no tab for a player, for a creature without a shop, without Merchants, or when Merchants throws', async () => {
  withMerchants({user: users.owner});
  let actor = merchant();
  assert.equal(npcTabs({actor, access: npcAccess(actor)}).some(t => t.id === 'shop'), false, 'players never get it');
  assert.equal(shopOf(actor), null);
  withMerchants({shop: null}); actor = merchant();
  assert.equal(npcTabs({actor, access: npcAccess(actor)}).some(t => t.id === 'shop'), false);
  installGlobals({user: users.gm, modules: {}}); actor = merchant();
  assert.equal(npcTabs({actor, access: npcAccess(actor)}).some(t => t.id === 'shop'), false);
  withMerchants({extra: {forActor: () => { throw new Error('[TEST] boom'); }}}); actor = merchant();
  assert.equal(shopOf(actor), null, 'never throws');
  assert.doesNotMatch(await new Sheet({document: actor})._renderHTML(), /data-tab="shop"/);
  withMerchants({user: users.owner}); actor = merchant();
  assert.equal((await NPC_ACTIONS['npc-shop-edit']({document: actor})).ok, false, 'a player is refused in the action too');
});
