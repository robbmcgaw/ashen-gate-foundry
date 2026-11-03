import test from 'node:test';
import assert from 'node:assert/strict';
import {createRegistry, validateEntry, playerMayOpen, DEFAULT_ICON} from '../scripts/registry.js';
import {ashenFallbackEntries} from '../scripts/presets/ashen-fallback.js';
import {makeGame, mod, accessApi} from './helpers.mjs';

const good = (over = {}) => ({id: 'thing', moduleId: 'm1', label: 'Thing', open: () => true, ...over});
const quiet = () => {};

test('validation: required fields, shapes and defaults; a bad entry throws and registers nothing', () => {
  const e = validateEntry(good({icon: 'fa-solid fa-star', tooltip: ' Open  it ', order: 5}));
  assert.equal(e.icon, 'fa-solid fa-star'); assert.equal(e.tooltip, 'Open it'); assert.equal(e.placement, 'menu'); assert.equal(e.audience, 'both');
  assert.equal(e.gating, 'player-access'); assert.equal(e.group, 'more'); assert.equal(e.gmOrder, 5);
  assert.equal(validateEntry(good({icon: '<script>'})).icon, DEFAULT_ICON, 'a bad icon falls back, never reaches markup');
  for (const bad of [null, {}, good({id: 'Bad Id'}), good({id: ''}), good({moduleId: ''}), good({label: '  '}), good({open: 'x'}), good({placement: 'floating'}),
    good({audience: 'everyone'}), good({gating: 'maybe'}), good({toggle: {isOpen: () => true}}), good({toggle: 'yes'})]) {
    assert.throws(() => validateEntry(bad), TypeError);
  }
  assert.ok(Object.isFrozen(e));
  assert.equal(validateEntry(good({needs: () => false})).needs, null, 'only the built-in table may carry a needs() check');
});

test('register is idempotent for a duplicate id (replaces), unregister reports, onChange fires and can be turned off', () => {
  const reg = createRegistry({game: makeGame(), warn: quiet});
  let n = 0; const off = reg.onChange(() => n++);
  reg.register(good()); reg.register(good({label: 'Thing two'}));
  assert.equal(reg.byId('thing').label, 'Thing two'); assert.equal(n, 2);
  assert.equal(reg.unregister('thing'), true); assert.equal(reg.unregister('thing'), false); assert.equal(n, 3);
  off(); reg.register(good()); assert.equal(n, 3);
  assert.throws(() => reg.register(good({id: 'X'})), TypeError); assert.equal(reg.byId('X'), null, 'nothing half-registered');
  assert.throws(() => reg.onChange('x'), TypeError);
});

test('a listener that throws does not stop the others or the registration', () => {
  const reg = createRegistry({game: makeGame(), warn: quiet});
  let ok = 0; reg.onChange(() => { throw new Error('boom'); }); reg.onChange(() => ok++);
  reg.register(good()); assert.equal(ok, 1); assert.ok(reg.byId('thing'));
});

test('precedence: a registration beats the fallback table for the same id, live, and the fallback returns on unregister', () => {
  const modules = new Map();
  const reg = createRegistry({game: makeGame({modules}), warn: quiet, fallback: ashenFallbackEntries(() => modules)});
  assert.equal(reg.byId('codex').source, 'fallback');
  reg.register(good({id: 'codex', moduleId: 'ashen-gate-locations', label: 'Codex!'}));
  assert.equal(reg.byId('codex').source, 'registered'); assert.equal(reg.byId('codex').label, 'Codex!');
  reg.unregister('codex'); assert.equal(reg.byId('codex').source, 'fallback');
  assert.equal(reg.entries('player').filter(e => e.id === 'codex').length, 1, 'never two entries for one id');
});

test('availability: unavailable while the module is inactive or missing; a registered entry needs no api to be offered to the GM', async () => {
  const modules = new Map([['m1', {active: false, api: {}}]]);
  const game = makeGame({modules});
  const reg = createRegistry({game, warn: quiet});
  reg.register(good({gating: 'none'}));
  assert.deepEqual((await reg.list({profile: 'gm'})).map(r => [r.id, r.available, r.reason]), [['thing', false, 'module-inactive']]);
  modules.get('m1').active = true;
  assert.equal((await reg.list({profile: 'gm'}))[0].available, true);
  modules.delete('m1');
  assert.equal((await reg.list({profile: 'gm'}))[0].reason, 'module-inactive');
});

test('gating for players: access contract, state contract, gm-only audience, access off, missing api (waiting), Test players, GM never gated', async () => {
  const mk = (api, extra = {}, user = {isGM: false, id: 'p1'}) => {
    const modules = new Map([['m1', mod(api)]]);
    const game = makeGame({modules, isGM: user.isGM, userId: user.id}); game.users = new Map([[user.id, user]]);
    Object.assign(game, extra);
    return {game, reg: createRegistry({game, warn: quiet}), modules};
  };
  const ids = async reg => (await reg.list({profile: 'player'})).map(e => e.id);
  let t = mk(accessApi(() => {}));  t.reg.register(good()); assert.deepEqual(await ids(t.reg), ['thing']);
  t = mk(accessApi(() => {}, {on: false})); t.reg.register(good()); assert.deepEqual(await ids(t.reg), [], 'access off');
  t = mk(accessApi(() => {}, {audience: 'gm-only'})); t.reg.register(good()); assert.deepEqual(await ids(t.reg), [], 'gm-only');
  t = mk({open() {}}); t.reg.register(good()); assert.deepEqual(await ids(t.reg), [], 'no playerAccess: fail closed');
  t = mk({open() {}, playerAccess: {contract: 'other/1', getState: () => ({})}}); t.reg.register(good()); assert.deepEqual(await ids(t.reg), []);
  t = mk({open() {}, playerAccess: {contract: 'ag-player-access/1', getState: () => ({contract: 'wrong', playerAccessEnabled: true})}}); t.reg.register(good()); assert.deepEqual(await ids(t.reg), []);
  t = mk({open() {}, playerAccess: {contract: 'ag-player-access/1', getState: () => { throw new Error('x'); }}}); t.reg.register(good()); assert.deepEqual(await ids(t.reg), [], 'a throwing module is skipped, not fatal');
  t = mk(accessApi(() => {}, {on: false})); t.reg.register(good({gating: 'none'})); assert.deepEqual(await ids(t.reg), ['thing'], "gating 'none'");
  t = mk(accessApi(() => {}, {on: false}), {}, {isGM: true, id: 'g'}); t.reg.register(good()); assert.deepEqual((await t.reg.list({profile: 'player'})).map(e => e.id), ['thing'], 'GM is never gated');
  // Test player: a non-GM listed in the Manager's testPlayers setting sees it as if access were on
  const tp = mk(accessApi(() => {}, {on: false}));
  tp.modules.set('ashen-gate-manager', {active: true});
  tp.game.settings.settings = {has: id => id === 'ashen-gate-manager.testPlayers'};
  tp.game.settings.get = (ns, key) => (ns === 'ashen-gate-manager' && key === 'testPlayers' ? ['p1'] : undefined);
  tp.reg.register(good()); assert.deepEqual(await ids(tp.reg), ['thing'], 'Test player');
  // waiting: module active, api not there yet
  const w = mk(undefined); w.reg.register(good());
  assert.equal((await w.reg.evaluate({profile: 'player', isGM: false})).waiting, true);
});

test('list: a player gets the player profile, available entries, no reasons; a GM gets both profiles with reasons', async () => {
  const modules = new Map([['m1', mod(accessApi(() => {}))], ['m2', {active: false}]]);
  const reg = createRegistry({game: makeGame({modules, isGM: false}), warn: quiet});
  reg.register(good({id: 'a'})); reg.register(good({id: 'b', moduleId: 'm2'})); reg.register(good({id: 'c', audience: 'gm', gating: 'none'}));
  const p = await reg.list({profile: 'gm'});
  assert.deepEqual(p.map(e => e.id), ['a'], 'a player asking for the gm profile still gets the player one, available only');
  assert.equal(p[0].available, undefined); assert.equal(p[0].open, undefined, 'no functions leak');
  const gmReg = createRegistry({game: makeGame({modules, isGM: true}), warn: quiet});
  gmReg.register(good({id: 'a'})); gmReg.register(good({id: 'b', moduleId: 'm2'})); gmReg.register(good({id: 'c', audience: 'gm', gating: 'none'}));
  assert.deepEqual((await gmReg.list({profile: 'player'})).map(e => [e.id, e.available]), [['a', true], ['b', false]]);
  assert.deepEqual((await gmReg.list({profile: 'gm'})).map(e => e.id).sort(), ['a', 'b', 'c']);
});

test('playerMayOpen: contract strings are compared exactly', async () => {
  assert.equal(await playerMayOpen(undefined), false); assert.equal(await playerMayOpen({}), false);
});
