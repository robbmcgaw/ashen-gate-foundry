// 0.94.0: (1) the NPC Codex query reads the sender the way Foundry V14 build 367 passes it; (2) the player dock layering.
// Mocked Foundry and CSS text checks: proves logic and wiring, not the live V14 stacking. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeFlag} from './foundry-mock.mjs'; // setFlag merges like Foundry (0.61.2)
import fs from 'node:fs';
import {createPeopleService, querySenderId} from '../scripts/people-service.mjs';
const CODEX_ACCESS_SETTING = 'codexPlayerAccess';
const createCodexService = ({game, moduleId}) => createPeopleService({game, moduleId, sourceModuleId: moduleId, access: () => Boolean(game.settings.get(moduleId, CODEX_ACCESS_SETTING))});

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const def = () => ({id: 'NPC-TEST-MIRA', entity_type: 'NPC', status: 'draft', version: '0.1.0', visibility: 'gm', scope: 'setting_adapter',
  name: '[TEST] Mira Vane', role: 'Ferry clerk', wants: 'SECRET-WANTS', portrayal: 'SECRET-PORTRAYAL', gm_notes: ['SECRET-NOTE'], art: {repo_path: null, forge_path: null}});

function world({access = true} = {}) {
  const flags = new Map();
  const mira = {id: 'mira', uuid: 'Actor.mira', name: 'Mira', img: 'm.webp', type: 'npc',
    getFlag: (m, k) => k === 'source' ? {sourceId: 'NPC-TEST-MIRA', definition: def()} : flags.get(k) ?? null,
    setFlag: async (m, k, v) => { flags.set(k, mergeFlag(flags.get(k), v)); }};
  const ash = {id: 'a1', name: '[TEST] Ash', type: 'character', hasPlayerOwner: true, getFlag: () => null, testUserPermission: u => u.id === 'u1'};
  const bo = {id: 'a2', name: '[TEST] Bo', type: 'character', hasPlayerOwner: true, getFlag: () => null, testUserPermission: u => u.id === 'u2'};
  const users = new Map([['u1', {id: 'u1', isGM: false}], ['u2', {id: 'u2', isGM: false}], ['gm', {id: 'gm', isGM: true}]]);
  const game = {user: {id: 'gm', isGM: true}, actors: {contents: [mira, ash, bo]}, users, modules: new Map(),
    settings: {get: (m, k) => k === CODEX_ACCESS_SETTING ? access : null}};
  return {game, users, svc: createCodexService({game, moduleId: 'ashen-gate-manager'})};
}
const secrets = x => assert.doesNotMatch(JSON.stringify(x), /SECRET/);

test('Foundry-shaped call handler(data, {timeout, user: UserDocument}) returns the player\'s filtered codex', async () => {
  const {svc, users} = world();
  await svc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  await svc.setReveal('NPC-TEST-MIRA', 'wants', {mode: 'actor', actorId: 'a1'});
  const own = await svc.handleQuery({}, {timeout: 10000, user: users.get('u1')});
  assert.equal(own.ok, true, own.message);
  assert.deepEqual(own.entries[0].fields.map(f => f.key), ['wants']);
  secrets(own.entries.map(e => ({...e, fields: e.fields.filter(f => f.key !== 'wants')})));
  const other = await svc.handleQuery({}, {timeout: 10000, user: users.get('u2')});
  assert.equal(other.ok, true);
  assert.deepEqual(other.entries[0].fields, [], 'another player does not get the first player\'s reveal');
});

test('a GM sender gets the party-level view; the old {userId} and {from} shapes still work', async () => {
  const {svc, users} = world();
  await svc.setReveal('NPC-TEST-MIRA', 'discovery', {mode: 'party'});
  const gm = await svc.handleQuery({}, {timeout: 10000, user: users.get('gm')});
  assert.equal(gm.ok, true); secrets(gm.entries);
  assert.equal((await svc.handleQuery({}, {userId: 'u1'})).ok, true);
  assert.equal((await svc.handleQuery({}, {from: 'u1'})).ok, true);
});

test('no resolvable sender is refused with "Unknown user."; so is an unknown id', async () => {
  const {svc} = world();
  for (const opts of [undefined, {}, {timeout: 1}, {user: {}}, {user: null}, {user: {id: 'nobody'}}]) {
    const r = await svc.handleQuery({}, opts);
    assert.deepEqual([r.ok, r.message], [false, 'Unknown user.'], JSON.stringify(opts));
  }
  assert.equal(querySenderId({user: {id: 'u1'}, userId: 'u2'}), 'u1');
  assert.equal(querySenderId({}), undefined);
});

test('player access off: a player is refused (GM-side re-check kept); a client-supplied payload cannot widen it', async () => {
  const {svc, users} = world({access: false});
  const r = await svc.handleQuery({known: ['NPC-TEST-MIRA']}, {timeout: 10000, user: users.get('u1')});
  assert.equal(r.ok, false); assert.match(r.message, /not shared/);
});

test('a non-GM client answering the query refuses (GM-only recheck stays)', async () => {
  const {svc, game, users} = world();
  game.user = {id: 'u1', isGM: false};
  const r = await svc.handleQuery({}, {timeout: 10000, user: users.get('u1')});
  assert.equal(r.ok, false);
});

