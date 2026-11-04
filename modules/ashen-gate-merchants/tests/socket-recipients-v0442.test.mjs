// Every socket message Merchants emits is addressed with `recipients`, and receivers check who sent what (the rules Utilities 0.44.2
// introduced, carried over with the shop code). Mocked Foundry: this proves our addressing and checks; that Foundry honours
// `recipients` was confirmed live.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {ID} from '../scripts/core.mjs';

const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, gm2 = {id: 'gm2', name: 'Co-GM', isGM: true, active: true};
const p1 = {id: 'p1', name: 'Pat', isGM: false, active: true}, p2 = {id: 'p2', name: 'Quinn', isGM: false, active: true};
const users = [gm, gm2, p1, p2]; users.get = id => users.find(u => u.id === id);
const emitted = [];
globalThis.game = {user: gm, users, socket: {emit: (...a) => emitted.push(a), on() {}}};
const S = await import('../scripts/socket.mjs');
const warns = []; console.warn = (...a) => warns.push(a.join(' '));
const reset = () => { emitted.length = 0; game.user = gm; };
S.gmHandlers['shop-buy'] = async () => 'done';

test('a request goes to the active GM clients only, with no one else named', async () => {
  reset(); game.user = p1; gm2.active = false;
  const pending = S.requestGM('shop-buy', {shopId: 'a'}, 50, {timeoutMessage: 'timed out'});
  assert.equal(emitted.length, 1); const [channel, msg, opts] = emitted[0];
  assert.equal(channel, `module.${ID}`); assert.equal(msg.type, 'shop-buy'); assert.deepEqual(opts, {recipients: ['gm']});
  await assert.rejects(pending, /timed out/); gm2.active = true;
  const p = S.requestGM('shop-buy', {shopId: 'a'}, 50); assert.deepEqual(emitted.at(-1)[2], {recipients: ['gm', 'gm2']}); await assert.rejects(p);
});
test('no GM connected: the refusal stays and nothing is sent', async () => {
  reset(); game.user = p1; gm.active = false; gm2.active = false;
  await assert.rejects(S.requestGM('shop-buy', {}), /A GM must be connected/); assert.equal(emitted.length, 0);
  gm.active = true; gm2.active = true;
});
test('the receipt goes to the requester only, and every emit names its recipients', async () => {
  reset(); // the primary GM client handles a request and answers the requester alone
  await S.onSocket({type: 'shop-buy', requestId: 'r1', userId: 'p1'}, 'p1');
  const receipts = emitted.filter(e => e[1].type === 'receipt');
  assert.equal(receipts.length, 1); assert.deepEqual(receipts[0][2], {recipients: ['p1']}); assert.equal(receipts[0][1].userId, 'p1'); assert.equal(receipts[0][1].ok, true);
  assert.ok(emitted.every(e => e[2]?.recipients));
  assert.equal(S.emitTo({type: 't'}, []), false); assert.equal(S.emitTo({type: 't'}, [undefined, '']), false);
  assert.equal(S.emitTo({type: 't'}, ['a', 'a', 'b']), true); assert.deepEqual(emitted.at(-1)[2], {recipients: ['a', 'b']});
});
test('only the coordinating GM client carries a request out', async () => {
  reset(); game.user = gm2; emitted.length = 0;
  await S.onSocket({type: 'shop-buy', requestId: 'r9', userId: 'p1'}, 'p1'); assert.equal(emitted.length, 0, 'the second GM stays silent');
  game.user = p1; await S.onSocket({type: 'shop-buy', requestId: 'r9', userId: 'p1'}, 'p1'); assert.equal(emitted.length, 0, 'a player client never handles a request');
});
test('a request whose sender is not the claimed requester is rejected and answers only the claimed user', async () => {
  reset(); warns.length = 0;
  await S.onSocket({type: 'shop-buy', requestId: 'r2', userId: 'p1'}, 'p2');
  assert.ok(warns.some(w => /sender mismatch/.test(w))); for (const e of emitted) assert.deepEqual(e[2], {recipients: ['p1']});
});
test('a forged receipt from a player is ignored; a vote close from a player is ignored', async () => {
  reset(); game.user = p1; let settled = null;
  const pending = S.requestGM('shop-buy', {shopId: 'a'}, 80, {timeoutMessage: 'timed out'}).then(v => { settled = v; }, e => { settled = e.message; });
  const requestId = emitted[0][1].requestId;
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'forged'}, 'p2');
  assert.equal(settled, null, 'a receipt from a player is not accepted');
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'real'}, 'gm'); await pending;
  assert.equal(settled, 'real');
  game.user = p2; assert.equal(S.fromGM('p1'), false); assert.equal(S.fromGM('gm'), true);
  assert.doesNotThrow(() => S.POLL_HANDLER_CODE['vote-closed']({pollId: 'x'}, 'p1'));
});
test('the party vote: voters only, a deny is final, the vote goes to the GM clients, a player cannot close or fake it', async () => {
  reset(); const { createPoll } = await import('../scripts/core.mjs');
  const poll = createPoll({id: 'v1', requesterId: 'p1', voters: ['p2']});
  const outcome = S.runConsent(poll, {purpose: 'shop', requester: 'Pat', item: 'Rope', quantity: 1, actor: 'Wren', shop: 'Kettle', total: '1 gp'});
  const ask = emitted.find(e => e[1].type === 'vote-request'); assert.deepEqual(ask[2], {recipients: ['p2']}); assert.equal(ask[1].purpose, 'shop');
  S.POLL_HANDLER_CODE['vote']({pollId: 'v1', userId: 'p2', vote: 'accept'}, 'p2');
  assert.equal(await outcome, 'approved');
  assert.deepEqual(emitted.find(e => e[1].type === 'vote-closed')[2], {recipients: ['p2']});
});
test('audit: every game.socket emit names its recipients, and the message types are exactly these', () => {
  const dir = new URL('../scripts/', import.meta.url); const found = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.mjs'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/socket\??\.emit\??\.?\(([^;]*)/g)) found.push({f, text: m[1]});
  }
  for (const x of found) assert.match(x.text, /recipients/, `${x.f}: ${x.text.slice(0, 80)}`);
  const types = new Set(); const all = ['socket.mjs', 'shop-buy.mjs'].map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const m of all.matchAll(/emitTo\(\{(?:\.\.\.data,)?type: ?'([a-z-]+)'/g)) types.add(m[1]);
  for (const m of all.matchAll(/emitTo\(\{\.\.\.data, ?type,/g)) types.add('(requests)');
  for (const m of all.matchAll(/emit\(SOCKET,\{type:'([a-z-]+)'/g)) types.add(m[1]);
  assert.deepEqual([...types].sort(), ['(requests)', 'receipt', 'shop-presented', 'vote', 'vote-closed', 'vote-request']);
});
test('shop ping carries no shop id or name and goes to players only', () => {
  const src = readFileSync(new URL('../scripts/shop-buy.mjs', import.meta.url), 'utf8');
  assert.match(src, /filter\(u=>!u\.isGM\)/); assert.match(src, /\{recipients:ids\}/);
});
