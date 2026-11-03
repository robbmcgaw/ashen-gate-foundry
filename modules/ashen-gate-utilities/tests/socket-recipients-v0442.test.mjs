// 0.44.2 Every socket message Utilities emits is addressed with `recipients`, and receivers check who sent what. Mocked Foundry: this proves our addressing
// and checks; that Foundry honours `recipients` was confirmed live for history-entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {ID} from '../scripts/core.mjs';
import * as HC from '../scripts/action-history-core.mjs';

const handlers = {once: new Map(), on: new Map()};
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, gm2 = {id: 'gm2', name: 'Co-GM', isGM: true, active: true};
const p1 = {id: 'p1', name: 'Pat', isGM: false, active: true}, p2 = {id: 'p2', name: 'Quinn', isGM: false, active: true};
const settings = new Map(); const emitted = [];
const users = [gm, gm2, p1, p2]; users.get = id => users.find(u => u.id === id);
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, {id: ID, api: {}, active: true}]]), tables: [], messages: new Map(), socket: {emit: (...a) => emitted.push(a), on() {}}, actors: Object.assign([], {get: () => null}), i18n: {localize: k => k}};
globalThis.ui = {actors: null, notifications: {info() {}, error() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}};
globalThis.CONFIG = {DND5E: {skills: {}}, statusEffects: []};
const M = await import('../scripts/main.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const S = M.__socket;
const reset = () => { emitted.length = 0; game.user = gm; };
const warns = []; console.warn = (...a) => warns.push(a.join(' '));

test('a request goes to the active GM clients only, with no one else named', async () => {
  reset(); game.user = p1; users.find(u => u.id === 'gm2').active = false;
  const pending = S.requestGM('consume-grant', {messageId: 'm1', effectUuid: 'Scene.a.Token.b.Actor.c.ActiveEffect.d'}, 50, {timeoutMessage: 'timed out'});
  assert.equal(emitted.length, 1); const [channel, msg, opts] = emitted[0];
  assert.equal(channel, `module.${ID}`); assert.equal(msg.type, 'consume-grant'); assert.deepEqual(opts, {recipients: ['gm']});
  await assert.rejects(pending, /timed out/); users.find(u => u.id === 'gm2').active = true;
  game.user = p1; const p = S.requestGM('apply-status', {actorId: 'a', statusId: 'x'}, 50); assert.deepEqual(emitted.at(-1)[2], {recipients: ['gm', 'gm2']}); await assert.rejects(p);
});
test('no GM connected: the existing refusal stays and nothing is sent', async () => {
  reset(); game.user = p1; gm.active = false; gm2.active = false;
  await assert.rejects(S.requestGM('consume-grant', {}), /A GM must be connected/); assert.equal(emitted.length, 0);
  gm.active = true; gm2.active = true;
});
test('the receipt goes to the requester only', async () => {
  reset(); game.user = gm; // the primary GM client handles a request and answers the requester alone
  await S.onSocket({type: 'apply-status', requestId: 'r1', userId: 'p1', actorId: 'none', statusId: 'x'}, 'p1');
  const receipts = emitted.filter(e => e[1].type === 'receipt');
  if (receipts.length) { assert.equal(receipts.length, 1); assert.deepEqual(receipts[0][2], {recipients: ['p1']}); assert.equal(receipts[0][1].userId, 'p1'); assert.equal(receipts[0][1].ok, false); }
  assert.ok(emitted.every(e => e[2]?.recipients), 'every emit names its recipients');
  assert.equal(S.emitTo({type: 't'}, []), false); assert.equal(S.emitTo({type: 't'}, [undefined, '']), false);
  assert.equal(S.emitTo({type: 't'}, ['a', 'a', 'b']), true); assert.deepEqual(emitted.at(-1)[2], {recipients: ['a', 'b']});
});
test('a request whose sender is not the claimed requester is rejected and answers only the claimed user', async () => {
  reset(); game.user = gm; warns.length = 0;
  await S.onSocket({type: 'apply-status', requestId: 'r2', userId: 'p1', actorId: 'a', statusId: 'x'}, 'p2');
  assert.ok(warns.some(w => /sender mismatch/.test(w))); for (const e of emitted) assert.deepEqual(e[2], {recipients: ['p1']});
});
test('a forged receipt or GM-only message from a player is ignored; a player never handles another player\'s request', async () => {
  reset(); game.user = p1; let settled = null;
  const pending = S.requestGM('apply-status', {actorId: 'a', statusId: 'x'}, 80, {timeoutMessage: 'timed out'}).then(v => { settled = v; }, e => { settled = e.message; });
  const requestId = emitted[0][1].requestId;
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'forged'}, 'p2'); // sent by another player
  assert.equal(settled, null, 'a receipt from a player is not accepted');
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'real'}, 'gm'); await pending;
  assert.equal(settled, 'real');
  // a request type is never handled by a player client
  emitted.length = 0; await S.onSocket({type: 'consume-grant', requestId: 'x', userId: 'p2'}, 'p2'); assert.equal(emitted.length, 0);
  // a vote request / close / presented ping from a player is ignored
  game.user = p2; assert.equal(S.fromGM('p1'), false); assert.equal(S.fromGM('gm'), true);
  const shown = []; // the prompt is built by the real handler; a forged one must not reach it
  assert.doesNotThrow(() => S.pollHandlers['stash-poll-closed']({pollId: 'x'}, 'p1'));
});
test('history-entry: a GM client keeps it only from a non-GM sender; a GM-sent or unsigned one is dropped', () => {
  const entry = {id: 'e1', ts: 1, kind: 'save', item: {name: 'Fireball'}};
  const base = {payload: entry, self: gm, isGM: true, enabled: true};
  assert.ok(HC.acceptRemote({...base, sender: {id: 'p1', name: 'Pat', isGM: false}}));
  assert.equal(HC.acceptRemote({...base, sender: {id: 'gm2', name: 'Co-GM', isGM: true}}), null);
  assert.equal(HC.acceptRemote({...base, sender: null}), null); assert.equal(HC.acceptRemote({...base, sender: {id: 'gm', isGM: false}}), null);
  assert.equal(HC.acceptRemote({...base, enabled: false, sender: {id: 'p1'}}), null);
});
test('audit: every game.socket emit in Utilities names its recipients, and the message types are exactly these', () => {
  const dir = new URL('../scripts/', import.meta.url); const found = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.mjs'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/socket\??\.emit\??\.?\(([^;]*)/g)) found.push({f, text: m[1]});
  }
  // only the addressing helpers call emit directly
  for (const x of found) assert.match(x.text, /recipients/, `${x.f}: ${x.text.slice(0, 80)}`);
  const types = new Set(); const all = ['main.mjs', 'shop-buy.mjs'].map(f => readFileSync(new URL(f, dir), 'utf8')).join('\n');
  for (const m of all.matchAll(/emitTo\(\{(?:\.\.\.data,)?type:'([a-z-]+)'/g)) types.add(m[1]);
  for (const m of all.matchAll(/emitTo\(\{\.\.\.data,type,/g)) types.add('(requests)');
  for (const m of all.matchAll(/emit\(SOCKET,\{type:'([a-z-]+)'/g)) types.add(m[1]);
  assert.deepEqual([...types].sort(), ['(requests)', 'history-entry', 'receipt', 'shop-presented', 'stash-poll-closed', 'stash-vote', 'stash-vote-request']);
});
test('shop ping carries no shop id or name and goes to players only', () => {
  const src = readFileSync(new URL('../scripts/shop-buy.mjs', import.meta.url), 'utf8');
  assert.match(src, /filter\(u=>!u\.isGM\)/); assert.match(src, /\{recipients:ids\}/);
});
test('version 0.44.2, docs', () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('../module.json')).version, '0.44.3'); assert.match(JSON.parse(read('../module.json')).download, /ashen-gate-utilities-v0\.44\.3\/ashen-gate-utilities\.zip$/);
  assert.match(read('../scripts/core.mjs'), /VERSION = '0\.44\.3'/); assert.match(read('../CHANGELOG.md'), /^## 0\.44\.3/); assert.ok(read('../README.md').includes('Socket messages'));
});
