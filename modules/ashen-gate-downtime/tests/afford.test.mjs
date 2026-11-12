/** Item 3: the affordability hint while planning (window and camp card). Read-only, never blocks. Synthetic [TEST] data; mocked Foundry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {StrictApplicationV2} from './strict-appv2.mjs';
import {makeTable, presented} from './fake-world.mjs';
import {createWallet} from '../scripts/gifts.mjs';

globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {DowntimeApp} = await import('../scripts/app.mjs');
const {CampOverlay} = await import('../scripts/camp-overlay.mjs');
const quiet = {info() {}, warn() {}, error() {}};
const CUSTOM = {id: 'DT-ACT-TEST-FEAST', status: 'draft', name: '[TEST] Feast', summary: '[TEST] a feast', description: '', category: '[TEST] Town', kind: 'custom',
  slots: 1, gold: 150, pay_source: 'character', requires_approval: null, outcome_text: '', visibility: 'players', adapter: null};
const STASH = {...CUSTOM, id: 'DT-ACT-TEST-SUPPLIES', name: '[TEST] Supplies', gold: 50, pay_source: 'party_stash'};

/** A Foundry-like game per user: Mira (p1) holds 20 pp, Bram (p2) 40 gp; the party purse 1 pp 2 gp. The purse refuses a player when `gated`. */
function gameFor(user, {gated = false, fund = true} = {}) {
  const owners = {A1: ['p1'], A2: ['p2']};
  const actor = (id, cur) => ({id, system: {currency: cur}, testUserPermission: (u, level) => level === 'OWNER' && (u.isGM || owners[id].includes(u.id))});
  const actors = new Map([['A1', actor('A1', {pp: 20, gp: 0, ep: 0, sp: 0, cp: 0})], ['A2', actor('A2', {pp: 0, gp: 40, ep: 0, sp: 0, cp: 0})]]);
  const purse = {adjust: async () => { throw new Error('read-only here'); }, totals: () => { if (gated && !user.isGM) throw new Error('The Party Fund is off for you.'); return {pp: 1, gp: 2, ep: 0, sp: 0, cp: 0}; }};
  return {user, actors, modules: new Map(fund ? [['ashen-gate-party-fund', {active: true, api: {purse}}]] : [])};
}
async function table(opts = {}) {
  const t = await presented(makeTable({wallet: user => createWallet({game: gameFor(user, opts)})}));
  await t.gm.service.saveActivity(CUSTOM);
  await t.gm.service.saveActivity(STASH);
  await t.gm.service.updatePeriod({activities: ['DT-ACT-WORKING', 'DT-ACT-SCRIBING', CUSTOM.id, STASH.id]});
  return t;
}

test('affordability: what the payer holds; the GM may let it wait when short; the party fund for the stash; nothing when the GM decides', async () => {
  const t = await table();
  assert.deepEqual(t.p1.service.affordability('A1', 150, 'character'), {short: false, text: 'You have 200 gp'});
  assert.deepEqual(t.p2.service.affordability('A2', 150, 'character'), {short: true, text: 'You have 40 gp: the GM may let the cost wait'});
  assert.deepEqual(t.p1.service.affordability('A1', 50, 'party_stash'), {short: true, text: 'The party fund has 12 gp: the GM may let the cost wait'});
  assert.deepEqual(t.p1.service.affordability('A1', 10, 'party_stash'), {short: false, text: 'The party fund has 12 gp'});
  assert.deepEqual(t.gm.service.affordability('A2', 150, 'character'), {short: true, text: '[TEST] Bram has 40 gp: the GM may let the cost wait'}, 'the GM planning for a character reads the name');
  assert.equal(t.p1.service.affordability('A1', 150, 'gm'), null);
  assert.equal(t.p1.service.affordability('A1', null, 'character'), null, 'cost set when approved');
  assert.equal(t.p1.service.affordability('A1', 0, 'character'), null);
});

test('affordability: a player never reads another character\'s coins, nor a purse the Party Fund keeps from them; without Party Fund nothing is said', async () => {
  const t = await table({gated: true});
  assert.equal(t.p1.service.affordability('A2', 150, 'character'), null, 'not their character');
  assert.equal(t.p1.service.affordability('A1', 50, 'party_stash'), null, 'the Party Fund refused: nothing said');
  assert.deepEqual(t.gm.service.affordability('A1', 50, 'party_stash'), {short: true, text: 'The party fund has 12 gp: the GM may let the cost wait'});
  const none = await table({fund: false});
  assert.equal(none.p1.service.affordability('A1', 50, 'party_stash'), null);
  assert.equal(makeTable().p1.service.affordability('A1', 50, 'character'), null, 'no wallet: nothing said');
});

test('the plan form and the camp card show it next to the gold, and it never blocks Add to plan', async () => {
  const t = await table();
  const app = new DowntimeApp({}, {service: t.p2.service, env: {game: {user: t.p2.user}, ui: {notifications: quiet}}, access: {get: () => true, set: async () => {}}});
  app.planForm.activityId = CUSTOM.id;
  let html = await app._renderHTML();
  assert.match(html, /Takes 1 day\. 150 gp · The character pays · You have 40 gp: the GM may let the cost wait\./);
  app.planForm.activityId = STASH.id;
  html = await app._renderHTML();
  assert.match(html, /50 gp · The party stash pays · The party fund has 12 gp: the GM may let the cost wait\./);
  app.planForm.activityId = 'DT-ACT-SCRIBING'; app.planForm.spell = '[TEST] Ward'; app.planForm.level = '1';
  html = await app._renderHTML();
  assert.match(html, /Takes 1 day and 50 gp · You have 40 gp: the GM may let the cost wait\./, 'free-text Scribing gives its gold too');
  // Short of gold, the plan still goes through.
  app.planForm = {...app.planForm, activityId: CUSTOM.id, start: '1', details: ''};
  await app.dispatch('plan-add', {});
  assert.equal(app.drafts.length, 1, 'never blocks');
  const camp = new CampOverlay({service: t.p1.service, plan: {drafts: [], actorId: null}, env: {game: {user: t.p1.user}, ui: {notifications: quiet}}});
  await camp.dispatch('place', {id: CUSTOM.id});
  assert.match(camp.html(), /150 gp · The character pays · You have 200 gp\./);
});
