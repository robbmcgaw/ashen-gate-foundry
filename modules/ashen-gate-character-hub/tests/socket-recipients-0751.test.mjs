/** 0.75.1: every socket message the Hub emits is addressed with `recipients`, and a receipt is accepted only from a GM sender (mocked Foundry; proves our addressing and checks, not the live socket). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import * as m from '../scripts/marks.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';

function world({user = users.owner, gm2 = true} = {}) {
  installGlobals({user});
  const sent = [];
  game.users = [{...users.gm, active: true}, {id: 'gm2', name: 'Co-GM', isGM: true, active: gm2}, {...users.owner, active: true}, {...users.observer, active: true}];
  game.users.get = id => game.users.find(u => u.id === id);
  game.socket = {emit: (...a) => sent.push(a), on: () => {}};
  const actor = makeActor({items: []});
  globalThis.fromUuidSync = uuid => uuid === actor.uuid ? actor : null;
  return {sent, actor};
}
const req = () => m.requestGM('mark-toggle', {sourceUuid: 'Actor.x', sceneId: 's', tokenId: 't', markId: 'vex'}, 60);

test('a request goes to the active GM clients only', async () => {
  const {sent} = world({gm2: false});
  const p = req();
  assert.equal(sent.length, 1); const [channel, msg, opts] = sent[0];
  assert.equal(channel, `module.${MODULE_ID}`); assert.equal(msg.type, 'mark-toggle'); assert.deepEqual(opts, {recipients: ['gm']});
  assert.equal((await p).ok, false);
  game.users.find(u => u.id === 'gm2').active = true; const q = req(); assert.deepEqual(sent.at(-1)[2], {recipients: ['gm', 'gm2']}); await q;
});

test('no GM connected: the refusal stays and nothing is sent', async () => {
  const {sent} = world(); game.users.forEach(u => { if (u.isGM) u.active = false; });
  const r = await req(); assert.equal(r.ok, false); assert.match(r.error ?? r.message ?? JSON.stringify(r), /GM must be connected/); assert.equal(sent.length, 0);
});

test('emitTo sends nothing to an empty list and de-duplicates', () => {
  const {sent} = world();
  assert.equal(m.emitTo({type: 't'}, []), false); assert.equal(m.emitTo({type: 't'}, [undefined, '']), false); assert.equal(sent.length, 0);
  assert.equal(m.emitTo({type: 't'}, ['a', 'a', 'b']), true); assert.deepEqual(sent[0][2], {recipients: ['a', 'b']});
});

test('the receipt goes to the requester only, and only a GM client answers', async () => {
  const {sent} = world(); game.user = {...users.gm, active: true};
  await m.onSocket({type: 'mark-toggle', requestId: 'r1', userId: 'owner', sourceUuid: 'Actor.none', sceneId: 's', tokenId: 't', markId: 'vex'}, 'owner');
  const receipts = sent.filter(e => e[1].type === 'receipt'); assert.equal(receipts.length, 1);
  assert.deepEqual(receipts[0][2], {recipients: ['owner']}); assert.equal(receipts[0][1].ok, false);
  // a request claiming to be another user is rejected and the refusal goes to the claimed user only
  sent.length = 0; await m.onSocket({type: 'mark-toggle', requestId: 'r2', userId: 'owner'}, 'observer');
  assert.match(sent[0][1].message, /sender mismatch/); assert.deepEqual(sent[0][2], {recipients: ['owner']});
  // a player client never handles requests
  sent.length = 0; game.user = {...users.owner, active: true}; await m.onSocket({type: 'mark-toggle', requestId: 'r3', userId: 'observer'}, 'observer'); assert.equal(sent.length, 0);
});

test('a receipt from a non-GM sender (or none) is ignored; one from a GM settles the request', async () => {
  const {sent} = world(); let settled = null;
  const p = m.requestGM('mark-toggle', {markId: 'vex'}, 150).then(v => { settled = v; });
  const {requestId} = sent[0][1];
  await m.onSocket({type: 'receipt', requestId, userId: 'owner', ok: true, message: 'forged'}, 'observer');
  await m.onSocket({type: 'receipt', requestId, userId: 'owner', ok: true, message: 'forged'}, 'owner');
  await m.onSocket({type: 'receipt', requestId, userId: 'owner', ok: true, message: 'forged'});
  assert.equal(settled, null, 'not accepted from a player or an unsigned message');
  await m.onSocket({type: 'receipt', requestId, userId: 'owner', ok: true, message: 'real'}, 'gm2'); await p;
  assert.deepEqual([settled.ok, settled.result], [true, 'real']);
});

test('audit: the only socket emit in the Hub is inside emitTo, and it names recipients', () => {
  const dir = new URL('../scripts/', import.meta.url); const found = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.mjs'))) for (const x of readFileSync(new URL(f, dir), 'utf8').matchAll(/socket\??\.emit\??\.?\(([^;]*)/g)) found.push({f, text: x[1]});
  assert.deepEqual(found.map(x => x.f), ['marks.mjs']); assert.match(found[0].text, /recipients/);
});

test('0.79.2: a request type that is not a handler of its own (constructor, toString, __proto__) is ignored, with no receipt', async () => {
  const {sent} = world({user: users.gm, gm2: false});
  for (const type of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) await m.onSocket({type, requestId: `r-${type}`, userId: 'owner'}, 'owner');
  assert.equal(sent.length, 0);
});
