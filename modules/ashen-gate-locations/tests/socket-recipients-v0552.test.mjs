/** 0.55.2: every module socket message is addressed (Foundry's `recipients` option) and receivers check who sent it.
 *  Mocked sockets and users: this proves the addressing and sender checks in code, not what a real Forge socket delivers. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {activeGmIds, emitTo, senderIsGM, senderIs} from '../scripts/socket-send.mjs';
import {createNotesService, SOCKET} from '../scripts/party-notes.mjs';
import {createShareService} from '../scripts/sharing.mjs';
import {createTravelChannel} from '../scripts/overland-socket.mjs';

class Users extends Map { [Symbol.iterator]() { return this.values(); } }
const mk = (gm2 = false) => new Users([
  ['gm', {id: 'gm', isGM: true, active: true}], ['gm2', {id: 'gm2', isGM: true, active: gm2}],
  ['p1', {id: 'p1', isGM: false, active: true}], ['p2', {id: 'p2', isGM: false, active: true}], ['p3', {id: 'p3', isGM: false, active: false}]]);
const rec = () => { const sent = []; return {sent, socket: {emit: (name, msg, opts) => sent.push({name, msg, opts})}}; };
const quiet = fn => async () => { const w = console.warn; console.warn = () => {}; try { await fn(); } finally { console.warn = w; } };

test('emitTo: always passes recipients, de-duplicates, and sends nothing for an empty list or no socket', () => {
  const {sent, socket} = rec();
  assert.equal(emitTo(socket, SOCKET, {a: 1}, ['gm', 'gm', '', null, 5]), true);
  assert.deepEqual(sent, [{name: SOCKET, msg: {a: 1}, opts: {recipients: ['gm']}}]);
  assert.equal(emitTo(socket, SOCKET, {a: 1}, []), false);
  assert.equal(emitTo(socket, SOCKET, {a: 1}, undefined), false);
  assert.equal(emitTo(socket, SOCKET, {a: 1}, 'p1'), true);
  assert.deepEqual(sent.at(-1).opts, {recipients: ['p1']});
  assert.equal(sent.length, 2);
  assert.equal(emitTo(undefined, SOCKET, {a: 1}, ['gm']), false);
  assert.deepEqual(activeGmIds(mk()), ['gm']);
  assert.deepEqual(activeGmIds(mk(true)), ['gm', 'gm2']);
  const u = mk();
  assert.equal(senderIsGM(u, 'gm'), true); assert.equal(senderIsGM(u, 'gm2'), true); assert.equal(senderIsGM(u, 'p1'), false);
  assert.equal(senderIsGM(u, undefined), false); assert.equal(senderIsGM(u, 'ghost'), false);
  assert.equal(senderIs('p1', 'p1'), true); assert.equal(senderIs('p1', 'p2'), false); assert.equal(senderIs(undefined, 'p1'), false);
});

test('Travel: the request goes to the active GM ids only; the receipt only to the requester; a receipt from a non-GM sender is ignored', quiet(async () => {
  const users = mk(true), p = rec(), g = rec();
  const player = createTravelChannel({users, currentUser: () => users.get('p1'), isPrimaryGM: () => false, service: null, socket: p.socket, randomId: () => 'rq', timeout: 40});
  let settled = null;
  const asked = player.send('scout').then(() => { settled = 'ok'; }, e => { settled = e.message; });
  assert.deepEqual(p.sent.map(s => [s.msg.type, s.opts]), [['travel-declare', {recipients: ['gm', 'gm2']}]]);
  await player.onSocket({type: 'travel-receipt', requestId: 'rq', userId: 'p1', ok: true}, 'p2');   // another player forges a receipt
  await player.onSocket({type: 'travel-receipt', requestId: 'rq', userId: 'p1', ok: true}, 'p1');   // the requester itself is not a GM
  await new Promise(r => setTimeout(r, 0)); assert.equal(settled, null, 'forged receipts settle nothing');
  await player.onSocket({type: 'travel-receipt', requestId: 'rq', userId: 'p1', ok: true}, 'gm2');
  await asked; assert.equal(settled, 'ok');
  // GM side: receipts go to the requester only, also for refusals.
  const gmCh = createTravelChannel({users, currentUser: () => users.get('gm'), isPrimaryGM: () => true, service: {receiveDeclare: async () => { throw new Error('no'); }}, socket: g.socket});
  await gmCh.onSocket({type: 'travel-declare', requestId: 'a', userId: 'p1', action: 'scout'}, 'p1');
  await gmCh.onSocket({type: 'travel-declare', requestId: 'b', userId: 'p1', action: 'scout'}, 'p2');   // claimed user is not the sender
  await gmCh.onSocket({type: 'travel-declare', requestId: 'c', userId: 'p1', action: 'scout'});         // no sender named
  assert.deepEqual(g.sent.map(s => [s.msg.type, s.msg.requestId, s.msg.ok, s.opts]), [['travel-receipt', 'a', false, {recipients: ['p1']}], ['travel-receipt', 'b', false, {recipients: ['p1']}], ['travel-receipt', 'c', false, {recipients: ['p1']}]]);
  // No GM connected: nothing is sent, the existing message stays.
  const none = new Users([['p1', {id: 'p1', isGM: false, active: true}]]), n = rec();
  await assert.rejects(createTravelChannel({users: none, currentUser: () => none.get('p1'), isPrimaryGM: () => false, service: null, socket: n.socket}).propose('LOC-X'), /No GM is connected/);
  assert.equal(n.sent.length, 0);
}));

test('Share: request to the GM ids only, receipt to the requester only, a receipt from a non-GM is ignored', quiet(async () => {
  const users = mk(), p = rec(), g = rec();
  const base = {users, isPrimaryGM: () => false, playerAccessEnabled: () => true, readAll: () => [], writeAll: async () => {}, timeout: 40};
  const player = createShareService({...base, currentUser: () => users.get('p1'), socket: p.socket, randomId: () => 'rq'});
  let out = null;
  const asked = player.request({ref: 'k', userIds: ['p2']}).then(v => { out = v; }, e => { out = e; });
  assert.deepEqual(p.sent.map(s => [s.msg.type, s.opts]), [['share-request', {recipients: ['gm']}]]);
  assert.equal(await player.onSocket({type: 'share-receipt', requestId: 'rq', userId: 'p1', ok: true, added: 1}, 'p2'), true);
  await new Promise(r => setTimeout(r, 0)); assert.equal(out, null, 'a player-sent receipt is ignored');
  await player.onSocket({type: 'share-receipt', requestId: 'rq', userId: 'p1', ok: true, added: 1}, 'gm');
  await asked; assert.deepEqual(out, {added: 1});
  const gmSvc = createShareService({...base, currentUser: () => users.get('gm'), isPrimaryGM: () => true, socket: g.socket});
  await gmSvc.onSocket({type: 'share-request', requestId: 'a', userId: 'p1', ref: 'k', userIds: ['p2']}, 'p1');
  await gmSvc.onSocket({type: 'share-request', requestId: 'b', userId: 'p1', ref: 'k', userIds: ['p2']}, 'p2');
  assert.deepEqual(g.sent.map(s => [s.msg.requestId, s.opts]), [['a', {recipients: ['p1']}], ['b', {recipients: ['p1']}]]);
  const lonely = new Users([['p1', {id: 'p1', isGM: false, active: true}]]), n = rec();
  await assert.rejects(createShareService({...base, users: lonely, currentUser: () => lonely.get('p1'), socket: n.socket}).request({ref: 'k', userIds: []}), /GM must be connected/);
  assert.equal(n.sent.length, 0);
}));

test('Party Notes: request to the GM ids only, the receipt (which can carry note text) to the requester only, a non-GM receipt is ignored', quiet(async () => {
  const users = mk(), p = rec(), g = rec();
  const base = {users, isPrimaryGM: () => false, playerAccessEnabled: () => true, readAll: () => [], readNotes: () => null, writeNotes: async () => {}, timeout: 40};
  const player = createNotesService({...base, currentUser: () => users.get('p1'), socket: p.socket, randomId: () => 'rq'});
  let out = null;
  const asked = player.request({op: 'save', ref: 'k', text: 'secret plan'}).then(v => { out = v; }, e => { out = e; });
  assert.deepEqual(p.sent.map(s => [s.msg.type, s.opts]), [['notes-request', {recipients: ['gm']}]]);
  await player.onSocket({type: 'notes-receipt', requestId: 'rq', userId: 'p1', ok: true, notes: {text: 'forged'}}, 'p2');
  await new Promise(r => setTimeout(r, 0)); assert.equal(out, null, 'a player-sent receipt is ignored');
  await player.onSocket({type: 'notes-receipt', requestId: 'rq', userId: 'p1', ok: true, notes: {text: 'real'}}, 'gm');
  await asked; assert.deepEqual(out, {text: 'real'});
  const gmSvc = createNotesService({...base, currentUser: () => users.get('gm'), isPrimaryGM: () => true, socket: g.socket});
  await gmSvc.onSocket({type: 'notes-request', requestId: 'a', userId: 'p1', op: 'nope', ref: 'k'}, 'p1');
  await gmSvc.onSocket({type: 'notes-request', requestId: 'b', userId: 'p1', op: 'nope', ref: 'k'}, 'p2');
  await gmSvc.onSocket({type: 'notes-request', requestId: 'c', userId: 'p1', op: 'nope', ref: 'k'});
  assert.deepEqual(g.sent.map(s => [s.msg.type, s.msg.requestId, s.opts]), ['a', 'b', 'c'].map(id => ['notes-receipt', id, {recipients: ['p1']}]));
  assert.deepEqual(g.sent.map(s => s.msg.ok), [false, false, false]);
}));

test('every game.socket.emit in the module goes through emitTo or carries recipients', () => {
  const dir = new URL('../scripts/', import.meta.url);
  const raw = [];
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.mjs'))) {
    for (const line of fs.readFileSync(new URL(f, dir), 'utf8').split('\n')) {
      if (/\.emit\(/.test(line) && !/^\s*(\/\/|\*)/.test(line) && f !== 'socket-send.mjs') raw.push([f, line.includes('recipients')]);
    }
  }
  assert.ok(raw.every(([, ok]) => ok), `an emit without recipients: ${JSON.stringify(raw.filter(r => !r[1]))}`);
});
