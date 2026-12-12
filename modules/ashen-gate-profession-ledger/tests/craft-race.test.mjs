// Two crafts by different crafters that use the same character's materials at the same time (two players drawing on a third
// character's stock, both handled on the GM client): crafts run one at a time and each reads the quantities on its turn, so the
// second is refused instead of both succeeding on one stock. Mocked actors with async writes: proves the logic, not the live world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {executeCraft, executeConsume} from '../scripts/crafting.mjs';

const tick = () => new Promise(r => setTimeout(r, 2));
let n = 0;
function actor(id, items) {
  const m = new Map(items.map(i => [i.id, {...i, system: {quantity: i.q}}]));
  return {id, name: `[TEST] ${id}`, system: {currency: {gp: 0}}, items: {get: x => m.get(x), [Symbol.iterator]: () => m.values()},
    async updateEmbeddedDocuments(t, list) { await tick(); for (const u of list) m.get(u._id).system.quantity = u['system.quantity']; },
    async deleteEmbeddedDocuments(t, ids) { await tick(); ids.forEach(i => m.delete(i)); },
    async createEmbeddedDocuments(t, list) { await tick(); const out = list.map(d => ({...d, id: `new${++n}`})); out.forEach(o => m.set(o.id, o)); return out; },
    async update() {}};
}
const recipe = {name: '[TEST] Bar', ingredients: [{name: 'Ore', quantity: 3}]};
const alloc = [{actorId: 'Owner', actorName: '[TEST] Owner', itemId: 'ore', name: 'Ore', quantity: 3}];

test('two crafts on one character\'s 5 Ore, each needing 3: one succeeds, one is refused, 2 Ore left', async () => {
  const owner = actor('Owner', [{id: 'ore', name: 'Ore', q: 5}]), A = actor('A', []), B = actor('B', []);
  const actors = {Owner: owner, A, B};
  const run = crafter => executeCraft({crafter, recipe, allocations: alloc, resultData: {name: '[TEST] Bar', system: {}}, resultId: 'ITEM-TEST-BAR', actorOf: id => actors[id], canWrite: () => true});
  const r = await Promise.allSettled([run(A), run(B)]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'rejected']);
  assert.match(r[1].reason.message, /only 2 × Ore/);
  assert.equal(owner.items.get('ore').system.quantity, 2);
  assert.equal([...B.items].length, 0, 'the refused crafter got nothing');
});
test('a craft and an enchantment on the same stock are serialised too', async () => {
  const owner = actor('Owner', [{id: 'ore', name: 'Ore', q: 3}]), A = actor('A', []);
  const actors = {Owner: owner, A};
  const r = await Promise.allSettled([
    executeCraft({crafter: A, recipe, allocations: alloc, resultData: {name: '[TEST] Bar', system: {}}, resultId: 'ITEM-TEST-BAR', actorOf: id => actors[id], canWrite: () => true}),
    executeConsume({crafter: owner, recipe, allocations: alloc, actorOf: id => actors[id], canWrite: () => true})]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'rejected']);
  assert.equal(owner.items.get('ore'), undefined, 'the Ore was used up once');
});
