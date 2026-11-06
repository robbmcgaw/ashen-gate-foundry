/**
 * 0.76.12: taking Concentration off a character ends it through dnd5e's Actor#endConcentration. Foundry's toggleStatusEffect only
 * finds an effect with the status's fixed id, and the effect dnd5e makes when a spell is cast has a random one, so the toggle
 * changed nothing while the Hub said it was taken off. Shapes below are what a live dnd5e 6.0.6 world showed. Mocked Foundry:
 * proves the logic, not the live UI.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import * as conds from '../scripts/conditions.mjs';

/** An Actor the way dnd5e 6.0.6 holds it: spell concentration effects with random ids, a fixed-id lookup in the toggle. */
function caster({effects = ['VReg3clKplfKWk62'], extraStatus = false} = {}) {
  const a = makeActor();
  a.name = '[TEST] Cleric';
  const live = new Set(effects);
  const sync = () => { a.statuses = new Set(live.size || extraStatus ? ['concentrating'] : []); };
  sync();
  a.concentration = {effects: {get size() { return live.size; }}};
  a.endCalls = 0;
  a.endConcentration = async () => { a.endCalls++; live.clear(); sync(); return []; };
  a.toggleStatusEffect = async (id, options) => { a.calls.push(['toggleStatusEffect', id, options]); /* only the fixed id 'dnd5econcentrati' is found: random ids are not */ return options?.active === false ? undefined : true; };
  return a;
}
// Utilities' own list offers Concentrating (it is in Foundry's registry), so the chip is there to click.
const world = actor => {
  const ok = () => true, none = async () => 'ok';
  installGlobals({user: users.gm, actors: [actor], modules: {'ashen-gate-utilities': {active: true, api: {conditions: {contract: 'ag-utilities-conditions/1', canApply: ok, apply: none, canRemove: ok, remove: none, canChangeActor: ok,
    choices: () => [{id: 'concentrating', label: 'Concentrating', img: 'c.svg'}, {id: 'prone', label: 'Prone', img: 'p.svg'}]}}}}});
  CONFIG.statusEffects = {concentrating: {name: 'Concentrating', _id: 'dnd5econcentrati'}, prone: {name: 'Prone'}};
  game.settings.get = () => []; game.settings.set = async () => {};
};

test('Foundry\'s own toggle leaves a spell\'s concentration on (the bug), endConcentration ends it', async () => {
  const a = caster();
  await a.toggleStatusEffect('concentrating', {active: false});
  assert.equal(a.statuses.has('concentrating'), true);
  await a.endConcentration();
  assert.equal(a.statuses.has('concentrating'), false);
});

test('the Hub chip ends concentration with endConcentration and says so only when it is gone', async () => {
  const a = caster(); world(a);
  const r = await conds.removeCondition(a, a.uuid, 'concentrating');
  assert.equal(r.ok, true);
  assert.equal(r.notice, 'Concentrating taken off [TEST] Cleric.');
  assert.equal(a.endCalls, 1);
  assert.equal(a.statuses.has('concentrating'), false);
  assert.equal(a.calls.some(c => c[0] === 'toggleStatusEffect'), false, 'nothing left for the generic toggle');
});

test('two stacked concentration effects both end', async () => {
  const a = caster({effects: ['AAA', 'BBB']}); world(a);
  assert.equal((await conds.removeCondition(a, a.uuid, 'concentrating')).ok, true);
  assert.equal(a.statuses.has('concentrating'), false);
});

test('what endConcentration leaves (a status-only effect with the fixed id) goes through the toggle', async () => {
  const a = caster({effects: ['AAA']}); world(a);
  a.endConcentration = async () => { a.endCalls++; a.statuses = new Set(['concentrating']); return []; };
  a.toggleStatusEffect = async (id, o) => { a.calls.push(['toggleStatusEffect', id, o]); a.statuses.delete(id); return false; };
  assert.equal((await conds.removeCondition(a, a.uuid, 'concentrating')).ok, true);
  assert.deepEqual(a.calls.at(-1), ['toggleStatusEffect', 'concentrating', {active: false}]);
});

test('a removal that did not happen is never claimed', async () => {
  const a = caster({effects: []}); world(a);
  a.statuses = new Set(['concentrating']); // kept by something the Actor cannot end (no concentration effects, so endConcentration does nothing)
  a.endConcentration = async () => { a.endCalls++; return []; };
  const r = await conds.removeCondition(a, a.uuid, 'concentrating');
  assert.equal(r.ok, false);
  assert.match(r.error, /^Could not take it off \[TEST\] Cleric: another effect or module keeps it/);
});

test('other statuses still use the toggle, and an Actor without endConcentration still works', async () => {
  const a = makeActor({statuses: ['prone', 'concentrating']}); world(a);
  assert.equal((await conds.removeCondition(a, a.uuid, 'prone')).ok, true);
  assert.deepEqual(a.calls.at(-1), ['toggleStatusEffect', 'prone', {active: false}]);
  assert.equal((await conds.removeCondition(a, a.uuid, 'concentrating')).ok, true);
  assert.deepEqual(a.calls.at(-1), ['toggleStatusEffect', 'concentrating', {active: false}]);
});

test('the GM client\'s side of a token removal ends concentration the same way', async () => {
  const a = caster(); world(a);
  const gob = a; gob.uuid = 'Actor.actor1';
  globalThis.fromUuidSync = () => a;
  game.scenes = {get: () => ({tokens: {get: () => ({actor: a})}})};
  const msg = {sourceUuid: a.uuid, sceneId: 's', tokenId: 't', statusId: 'concentrating', active: false};
  assert.equal(await conds.conditionToggleOnGM(msg, users.gm), 'removed');
  assert.equal(a.endCalls, 1);
});
