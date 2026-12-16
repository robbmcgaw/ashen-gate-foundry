// 0.1.0 The module socket (module.ashen-gate-combat-rolls): every message is addressed with `recipients`, and receivers check who sent what.
// Copied from the Utilities 0.44.2 tests for the two messages that moved with the panel. Mocked Foundry: this proves our addressing and checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {ID} from '../scripts/constants.mjs';
import * as HC from '../scripts/action-history-core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

const handlers = {once: new Map(), on: new Map()};
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, gm2 = {id: 'gm2', name: 'Co-GM', isGM: true, active: true};
const p1 = {id: 'p1', name: 'Pat', isGM: false, active: true}, p2 = {id: 'p2', name: 'Quinn', isGM: false, active: true};
const settings = new Map(); const emitted = []; const menus = [];
const users = [gm, gm2, p1, p2]; users.get = id => users.find(u => u.id === id);
const module = {id: ID, api: {}, active: true};
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), registerMenu: (n, k, o) => menus.push([n, k, o]), get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, module]]), messages: new Map(), socket: {emit: (...a) => emitted.push(a), on() {}}, actors: Object.assign([], {get: () => null}), i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, error() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}};
globalThis.CONFIG = {DND5E: {}, statusEffects: []};
const M = await import('../scripts/main.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const S = M.__socket;
const reset = () => { emitted.length = 0; game.user = gm; };
const warns = []; console.warn = (...a) => warns.push(a.join(' '));

test('init registers the options menu and ready publishes the api', () => {
  assert.equal(menus.length, 1); assert.equal(menus[0][0], ID); assert.equal(menus[0][2].restricted, false); assert.equal(typeof menus[0][2].type, 'function');
  assert.deepEqual(Object.keys(module.api).sort(), ['contract', 'open', 'openEffects', 'openHistory', 'openOptions', 'reopenLast', 'requestEffects', 'version']);
  assert.equal(module.api.version, MODULE_VERSION); assert.equal(module.api.playerAccess, undefined, 'no Player Access contract: there is no launcher window');
  assert.equal(settings.get(`${ID}.attackPanelEnabled`).value, true, 'the panel settings live in this module namespace');
  assert.equal(settings.has('ashen-gate-utilities.attackPanelEnabled'), false);
});
test('a request goes to the active GM clients only, with no one else named', async () => {
  reset(); game.user = p1; users.find(u => u.id === 'gm2').active = false;
  const pending = S.requestGM('consume-grant', {messageId: 'm1', effectUuid: 'Scene.a.Token.b.Actor.c.ActiveEffect.d'}, 50, {timeoutMessage: 'timed out'});
  assert.equal(emitted.length, 1); const [channel, msg, opts] = emitted[0];
  assert.equal(channel, `module.${ID}`); assert.equal(channel, 'module.ashen-gate-combat-rolls'); assert.equal(msg.type, 'consume-grant'); assert.deepEqual(opts, {recipients: ['gm']});
  await assert.rejects(pending, /timed out/); users.find(u => u.id === 'gm2').active = true;
  game.user = p1; const p = S.requestGM('consume-grant', {messageId: 'm2'}, 50); assert.deepEqual(emitted.at(-1)[2], {recipients: ['gm', 'gm2']}); await assert.rejects(p);
});
test('no GM connected: the refusal is the same and nothing is sent', async () => {
  reset(); game.user = p1; gm.active = false; gm2.active = false;
  await assert.rejects(S.requestGM('consume-grant', {}), /A GM must be connected/); assert.equal(emitted.length, 0);
  gm.active = true; gm2.active = true;
});
test('the receipt goes to the requester only, and an unverifiable request is refused', async () => {
  reset(); game.user = gm;
  await S.onSocket({type: 'consume-grant', requestId: 'r1', userId: 'p1', messageId: 'none', effectUuid: 'x'}, 'p1');
  const receipts = emitted.filter(e => e[1].type === 'receipt');
  assert.equal(receipts.length, 1); assert.deepEqual(receipts[0][2], {recipients: ['p1']}); assert.equal(receipts[0][1].userId, 'p1'); assert.equal(receipts[0][1].ok, false);
  assert.ok(emitted.every(e => e[2]?.recipients), 'every emit names its recipients');
  assert.equal(S.emitTo({type: 't'}, []), false); assert.equal(S.emitTo({type: 't'}, [undefined, '']), false);
  assert.equal(S.emitTo({type: 't'}, ['a', 'a', 'b']), true); assert.deepEqual(emitted.at(-1)[2], {recipients: ['a', 'b']});
});
test('only the coordinating GM client answers a request', async () => {
  reset(); game.user = gm2; await S.onSocket({type: 'consume-grant', requestId: 'r9', userId: 'p1'}, 'p1');
  assert.equal(emitted.length, 0, 'gm2 is not the lowest GM id');
});
test('a request whose sender is not the claimed requester is rejected and answers only the claimed user', async () => {
  reset(); game.user = gm; warns.length = 0;
  await S.onSocket({type: 'consume-grant', requestId: 'r2', userId: 'p1'}, 'p2');
  assert.ok(warns.some(w => /sender mismatch/.test(w))); assert.ok(emitted.length >= 1); for (const e of emitted) assert.deepEqual(e[2], {recipients: ['p1']});
});
test('a forged receipt from a player is ignored; a player never handles another player\'s request', async () => {
  reset(); game.user = p1; let settled = null;
  const pending = S.requestGM('consume-grant', {messageId: 'm3'}, 80, {timeoutMessage: 'timed out'}).then(v => { settled = v; }, e => { settled = e.message; });
  const requestId = emitted[0][1].requestId;
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'forged'}, 'p2');
  assert.equal(settled, null, 'a receipt from a player is not accepted');
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'real'}, 'gm'); await pending;
  assert.equal(settled, 'real');
  emitted.length = 0; await S.onSocket({type: 'consume-grant', requestId: 'x', userId: 'p2'}, 'p2'); assert.equal(emitted.length, 0);
  assert.equal(S.fromGM('p1'), false); assert.equal(S.fromGM('gm'), true);
});
test('0.10.2: a request or receipt Foundry does not name a sender for is refused (as Cinders does)', async () => {
  reset(); game.user = gm; warns.length = 0;
  await S.onSocket({type: 'consume-grant', requestId: 'u1', userId: 'p1', messageId: 'm', effectUuid: 'x'}, undefined);
  assert.ok(warns.some(w => /sender unknown/.test(w)), warns.join('|'));
  assert.ok(emitted.every(e => e[1].ok === false));
  game.user = p1; let settled = null;
  const pending = S.requestGM('consume-grant', {messageId: 'm4'}, 60, {timeoutMessage: 'timed out'}).then(v => { settled = v; }, e => { settled = e.message; });
  const requestId = emitted.at(-1)[1].requestId;
  await S.onSocket({type: 'receipt', requestId, userId: 'p1', ok: true, message: 'unsigned'});
  assert.equal(settled, null, 'an unsigned receipt is not accepted'); await pending; assert.equal(settled, 'timed out');
  assert.equal(S.fromGM(undefined), false); assert.equal(S.fromGM(null), false);
});
test('history-entry: a GM client keeps it only from a non-GM sender; a GM-sent or unsigned one is dropped', () => {
  const entry = {id: 'e1', ts: 1, kind: 'save', item: {name: 'Fireball'}};
  const base = {payload: entry, self: gm, isGM: true, enabled: true};
  assert.ok(HC.acceptRemote({...base, sender: {id: 'p1', name: 'Pat', isGM: false}}));
  assert.equal(HC.acceptRemote({...base, sender: {id: 'gm2', name: 'Co-GM', isGM: true}}), null);
  assert.equal(HC.acceptRemote({...base, sender: null}), null); assert.equal(HC.acceptRemote({...base, sender: {id: 'gm', isGM: false}}), null);
  assert.equal(HC.acceptRemote({...base, enabled: false, sender: {id: 'p1'}}), null);
});
test('audit: every game.socket emit in Combat Rolls names its recipients, and the message types are exactly these', () => {
  const dir = new URL('../scripts/', import.meta.url); const found = [];
  for (const f of readdirSync(dir).filter(x => x.endsWith('.mjs'))) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/socket\??\.emit\??\.?\(([^;]*)/g)) found.push({f, text: m[1]});
  }
  for (const x of found) assert.match(x.text, /recipients/, `${x.f}: ${x.text.slice(0, 80)}`);
  const types = new Set(); const all = readFileSync(new URL('main.mjs', dir), 'utf8');
  for (const m of all.matchAll(/emitTo\(\{(?:\.\.\.data, )?type: '([a-z-]+)'/g)) types.add(m[1]);
  for (const m of all.matchAll(/emitTo\(\{\.\.\.data, type,/g)) types.add('(requests)');
  assert.deepEqual([...types].sort(), ['(requests)', 'history-entry', 'receipt']);
});

// 0.10.2: the GM client answers at most 12 requests per player in 10 seconds and ignores oversized messages.
test('0.10.2 a flood of requests from one player is refused after the limit; an oversized message is ignored', async () => {
  reset(); game.user = gm; users.find(u => u.id === 'gm2').active = false;
  M.resetRequestLimiterForTests();
  p1.active = false; // the requester check answers at once ("Unknown requester."), after the limit is counted
  for (let i = 0; i < 14; i++) await S.onSocket({type: 'reveal-ac', requestId: `r${i}`, userId: 'p1', messageId: 'missing', targetUuid: 'x'}, 'p1');
  p1.active = true;
  const receipts = emitted.filter(([, m]) => m.type === 'receipt').map(([, m]) => m.message);
  assert.equal(receipts.length, 14, 'every request still gets an answer');
  assert.equal(receipts.filter(m => /Too many requests/.test(m)).length, 2, 'the 13th and 14th are refused');
  emitted.length = 0;
  await S.onSocket({type: 'reveal-ac', requestId: 'big', userId: 'p2', pad: 'a'.repeat(9000)}, 'p2');
  assert.equal(emitted.length, 0, 'an oversized message gets no answer and runs nothing');
  M.resetRequestLimiterForTests(); users.find(u => u.id === 'gm2').active = true;
});
