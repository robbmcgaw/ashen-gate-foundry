// Overlapping moves of one stash item: every move runs through one queue on the GM client and finds the item again there, so the
// second of two overlapping moves is refused instead of leaving a duplicate. Mocked Foundry globals (the server writes are async and
// interleave the way two socket requests do on the GM client): proves the logic, not the live Foundry world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';

const handlers = {once: new Map(), on: new Map()}, settings = new Map(), sent = [];
let socketHandler = null, nextId = 0;
const freshId = () => `id${String(++nextId).padStart(14, '0')}`;
const pause = () => new Promise(r => setTimeout(r, 1));
globalThis.HTMLElement = class {};
globalThis.foundry = {utils: {randomID: freshId}, applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } async render() { return this; } async close() {} }}}};
const gm = {id: 'gm', name: 'GM', isGM: true, active: true}, alice = {id: 'alice', name: 'Alice', isGM: false, active: true}, bob = {id: 'bob', name: 'Bob', isGM: false, active: true};
const docs = new Map();
function mkItems(actor) {
  const m = new Map();
  return {get: id => m.get(id), get size() { return m.size; }, get contents() { return [...m.values()]; }, [Symbol.iterator]: () => m.values(),
    add(data) {
      const id = data._id ?? freshId();
      const item = {...structuredClone(data), id, documentName: 'Item', parent: actor,
        toObject() { const {id: _i, documentName: _d, parent: _p, uuid: _u, toObject: _t, delete: _x, update: _y, ...rest} = this; return structuredClone({...rest, _id: this.id}); },
        async delete() { await pause(); m.delete(this.id); docs.delete(this.uuid); return this; },
        async update(d) { await pause(); if ('system.quantity' in d) this.system.quantity = d['system.quantity']; return this; }};
      item.uuid = `Actor.${actor.id}.Item.${id}`; m.set(id, item); docs.set(item.uuid, item); return item;
    }};
}
function mkActor(id, name, owner, flags = {}) {
  const a = {id, name, type: owner ? 'character' : 'npc', documentName: 'Actor', flags, getFlag: (ns, k) => flags[ns]?.[k], testUserPermission: u => u.isGM || u.id === owner,
    async createEmbeddedDocuments(t, list, o = {}) { await pause(); return list.map(d => a.items.add(o.keepId ? d : {...d, _id: undefined})); },
    async deleteEmbeddedDocuments(t, ids) { await pause(); return Promise.all(ids.map(i => a.items.get(i)?.delete())); },
    update: async d => { a.lastUpdate = d; }};
  a.items = mkItems(a); return a;
}
const stash = mkActor('stash', '[TEST] Party Stash', null, {[ID]: {partyStash: true}});
const pcA = mkActor('pcA', '[TEST] Wren', 'alice'), pcB = mkActor('pcB', '[TEST] Ash', 'bob');
const users = [gm, alice, bob]; users.get = id => users.find(u => u.id === id);
const actors = [stash, pcA, pcB]; actors.get = id => actors.find(x => x.id === id);
globalThis.fromUuid = async u => docs.get(u) ?? null; globalThis.fromUuidSync = u => docs.get(u) ?? null;
globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: {OBSERVER: 2}};
globalThis.game = {user: gm, users, actors, items: mkItems(null), time: {worldTime: 0}, modules: new Map([[ID, {id: ID, active: true}]]), tables: [], messages: new Map(), i18n: {localize: x => x},
  settings: {register: (ns, key, o) => settings.set(`${ns}.${key}`, {value: o.default, onChange: o.onChange}), get: (ns, key) => settings.get(`${ns}.${key}`)?.value, set: async (ns, key, v) => { const x = settings.get(`${ns}.${key}`); x.value = v; x.onChange?.(v); }},
  socket: {emit: (ch, msg) => sent.push(msg), on: (ch, fn) => { socketHandler = fn; }}};
globalThis.CONFIG = {DND5E: {skills: {}}, statusEffects: [], Item: {typeLabels: {weapon: 'Weapon'}}};
globalThis.ui = {notifications: {info: () => {}, warn: () => {}, error: () => {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => handlers.on.set(k, fn), off: () => {}};
await import('../scripts/main.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const api = game.modules.get(ID).api;
await game.settings.set(ID, 'playerAccessEnabled', true);
await api.stash.setEnabled(true);
await api.stash.setVoteRequired(false);
const count = (actor, name) => [...actor.items].filter(i => i.name === name).length;
const receipt = id => sent.find(m => m.type === 'receipt' && m.requestId === id);

test('two deposits of one item at once: one moves it, the other is refused, and there is one copy', async () => {
  game.user = gm;
  const sword = pcA.items.add({name: '[TEST] Sword', type: 'weapon', system: {quantity: 1, container: null}});
  const r = await Promise.allSettled([api.stash.deposit(sword.uuid), api.stash.deposit(sword.uuid)]);
  assert.deepEqual(r.map(x => x.status).sort(), ['fulfilled', 'rejected']);
  assert.match(r.find(x => x.status === 'rejected').reason.message, /no longer there/);
  assert.equal(count(stash, '[TEST] Sword'), 1); assert.equal(count(pcA, '[TEST] Sword'), 0);
});
test('two player deposit requests for one item on the GM client: one copy only', async () => {
  game.user = gm;
  const rope = pcA.items.add({name: '[TEST] Rope', type: 'loot', system: {quantity: 1, container: null}});
  await Promise.all([socketHandler({type: 'stash-deposit', requestId: 'd1', userId: 'alice', itemUuid: rope.uuid}, 'alice'),
    socketHandler({type: 'stash-deposit', requestId: 'd2', userId: 'alice', itemUuid: rope.uuid}, 'alice')]);
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual([receipt('d1').ok, receipt('d2').ok].sort(), [false, true]);
  assert.equal(count(stash, '[TEST] Rope'), 1); assert.equal(count(pcA, '[TEST] Rope'), 0);
});
test('a GM Take racing a player Take: one character gets the item, the other request is refused', async () => {
  game.user = gm;
  const sword = [...stash.items].find(i => i.name === '[TEST] Sword');
  const player = socketHandler({type: 'stash-withdraw', requestId: 'w1', userId: 'bob', itemId: sword.id, actorId: 'pcB'}, 'bob');
  const mine = api.stash.withdraw(sword.id, 'pcA').then(v => ({ok: true, v}), e => ({ok: false, e: e.message}));
  const [gmResult] = await Promise.all([mine, player]);
  await new Promise(r => setTimeout(r, 30));
  assert.equal([gmResult.ok, receipt('w1').ok].filter(Boolean).length, 1, 'exactly one Take succeeds');
  assert.equal(count(stash, '[TEST] Sword') + count(pcA, '[TEST] Sword') + count(pcB, '[TEST] Sword'), 1, 'still exactly one sword');
  assert.equal(count(stash, '[TEST] Sword'), 0);
});
test('a Take racing a Delete of the same item: never both, and nothing is duplicated', async () => {
  game.user = gm;
  const gem = stash.items.add({name: '[TEST] Gem', type: 'loot', system: {quantity: 1, container: null}});
  const r = await Promise.allSettled([api.stash.withdraw(gem.id, 'pcA'), api.stash.deleteItem(gem.id)]);
  assert.deepEqual(r.map(x => x.status), ['fulfilled', 'rejected']);
  assert.equal(count(stash, '[TEST] Gem'), 0); assert.equal(count(pcA, '[TEST] Gem'), 1);
});
