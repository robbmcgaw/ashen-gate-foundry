import test from 'node:test';
import assert from 'node:assert/strict';
import {createChannel, activeGmIds} from '../scripts/channel.mjs';
import {makeTable, presented, userP1} from './fake-world.mjs';
import {isTestPlayer} from '../scripts/ag-test-players.mjs';
import {playerAccessAllowed, accessState, setPlayerAccess, PLAYER_ACCESS_CONTRACT} from '../scripts/player-access.mjs';
import {createApi} from '../scripts/api.mjs';
import {CONTRACT} from '../scripts/constants.mjs';

class Users extends Map { [Symbol.iterator]() { return this.values(); } }
const users = new Users([['gm1', {id: 'gm1', isGM: true, active: true}], ['p1', {id: 'p1', isGM: false, active: true}], ['p2', {id: 'p2', isGM: false, active: true}]]);

test('the GM client refuses a request whose sender is not the user it names, and answers only the real sender', async () => {
  const sent = [];
  const gm = createChannel({users, currentUser: () => users.get('gm1'), isPrimaryGM: () => true, socket: {emit: (e, m, o) => sent.push({m, o})}, handle: async () => ({fine: true})});
  await gm.onSocket({type: 'ask', requestId: 'r1', action: 'request', payload: {}, userId: 'p1'}, 'p2');
  assert.equal(sent[0].m.ok, false); assert.match(sent[0].m.message, /sender mismatch/); assert.deepEqual(sent[0].o.recipients, ['p1']);
  await gm.onSocket({type: 'ask', requestId: 'r2', action: 'request', payload: {}, userId: 'p1'}, 'p1');
  assert.equal(sent[1].m.ok, true);
  await gm.onSocket({type: 'ask', requestId: 'r3', action: 'request', payload: {}, userId: 'gm1'}, 'gm1');
  assert.match(sent[2].m.message, /Unknown requester/);
});

test('only the primary GM client acts on requests; a player client ignores them', async () => {
  const sent = [];
  const handled = [];
  const handle = async a => handled.push(a);
  const second = createChannel({users, currentUser: () => users.get('gm1'), isPrimaryGM: () => false, socket: {emit: (e, m) => sent.push(m)}, handle});
  const player = createChannel({users, currentUser: () => users.get('p2'), isPrimaryGM: () => false, socket: {emit: (e, m) => sent.push(m)}, handle});
  for (const c of [second, player]) await c.onSocket({type: 'ask', requestId: 'r', action: 'request', payload: {}, userId: 'p1'}, 'p1');
  assert.deepEqual([sent.length, handled.length], [0, 0]);
});

test('receipts and pushes are believed only from a GM, and only for the right player', async () => {
  const pushes = [];
  let resolved = null;
  const p1 = createChannel({users, currentUser: () => users.get('p1'), isPrimaryGM: () => false, timeout: 50, randomId: () => 'req1', onPush: (k, p) => pushes.push([k, p]), socket: {emit() {}}});
  const pending = p1.ask('request', {}).then(v => { resolved = v; }, e => { resolved = e; });
  await p1.onSocket({type: 'receipt', requestId: 'req1', userId: 'p1', ok: true, data: 'forged'}, 'p2');
  await p1.onSocket({type: 'receipt', requestId: 'req1', userId: 'p2', ok: true, data: 'wrong user'}, 'gm1');
  await p1.onSocket({type: 'push', kind: 'result', payload: {requestId: 'x'}}, 'p2');
  await new Promise(r => setTimeout(r, 5));
  assert.equal(resolved, null); assert.deepEqual(pushes, []);
  await p1.onSocket({type: 'push', kind: 'result', payload: {requestId: 'x'}}, 'gm1');
  assert.equal(pushes.length, 1);
  await p1.onSocket({type: 'receipt', requestId: 'req1', userId: 'p1', ok: true, data: 'real'}, 'gm1');
  await pending;
  assert.equal(resolved, 'real');
  assert.deepEqual(activeGmIds(users), ['gm1']);
});

test('a GM does not send requests through the socket', async () => {
  const gm = createChannel({users, currentUser: () => users.get('gm1'), isPrimaryGM: () => true, socket: {emit() {}}});
  await assert.rejects(gm.ask('request', {}), /Only players/);
});

test('Test players follow Player Access exactly as in the other modules and gain no GM power', async () => {
  const mgr = (ids = ['p1']) => ({user: userP1, users: new Map([['p1', userP1]]), modules: new Map([['ashen-gate-manager', {active: true}]]), settings: {settings: new Map([['ashen-gate-manager.testPlayers', {}]]),
    get: (m, k) => (k === 'testPlayers' ? ids : false)}});
  assert.equal(isTestPlayer(userP1, mgr()), true);
  assert.equal(playerAccessAllowed(mgr(), 'ashen-gate-downtime'), true, 'a Test player sees it even with Player Access off');
  assert.equal(playerAccessAllowed(mgr([]), 'ashen-gate-downtime'), false);
  assert.equal(accessState({settings: {get: () => true}}, 'ashen-gate-downtime').contract, PLAYER_ACCESS_CONTRACT);
  await assert.rejects(setPlayerAccess({user: userP1, settings: {set() {}}}, 'ashen-gate-downtime', false), /Only a GM/);
});

test('the API carries the contract id and the pieces other modules need', async () => {
  const t = await presented(makeTable());
  const api = createApi({service: t.p1.service, open() {}, game: {user: userP1, settings: {get: () => true}}});
  assert.equal(api.contract, 'ag-downtime/1'); assert.equal(CONTRACT, 'ag-downtime/1');
  for (const fn of ['getPeriod', 'getBudget', 'registerActivity', 'request', 'charge', 'onResolved', 'resolve']) assert.equal(typeof api[fn], 'function', fn);
  assert.equal(api.getPeriod().length, 7);
  const r = await api.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', inputs: {start: 1, span: 1, details: '[TEST] via api'}});
  assert.equal(r.status, 'pending');
  assert.deepEqual(Object.keys(api.extensions), ['extendedGathering']);
  assert.equal(api.playerAccess.contract, 'ag-player-access/1');
});
