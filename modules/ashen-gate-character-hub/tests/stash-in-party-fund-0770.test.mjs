/**
 * 0.77.0: the stash moved from Utilities to Ashen Gate | Party Fund (Party Fund 0.3.0, Utilities 0.51.0). The Hub reads the Party Fund first and
 * an older Utilities (up to 0.50.x) second, never both, and a Utilities 0.51.0 shim never takes the Party Fund's place. Mocked Foundry: logic and
 * markup only, not the live sheet.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {partyStashHtml, partyStashUsable, depositToParty, openPartner, embedApi, electrumEnabled, electrumHidden, stashProvider, PANELS, panelState} from '../scripts/partners.mjs';
import {stashModuleId, hiddenReason, canSee, PARTS, PARTY_FUND_ID, UTILITIES_ID, partForPartner} from '../scripts/visibility.mjs';
import {canEdit} from '../scripts/actions.mjs';
import {notACreature} from '../scripts/companions.mjs';

const FUND = PARTY_FUND_ID, UTIL = UTILITIES_ID;
const calls = [];
const access = on => ({getState: () => ({contract: 'ag-player-access/1', playerAccessEnabled: on})});
const stashApi = (tag, {enabled = true, items = []} = {}) => ({isEnabled: () => enabled, deposit: async uuid => { calls.push([`${tag}.deposit`, uuid]); return 'Stashed.'; }, listItems: () => items, open: () => calls.push([`${tag}.stash.open`])});
const fund = (o = {}) => ({active: true, api: {playerAccess: access(true), open: () => calls.push(['fund.open']), purse: {totals: () => ({pp: 0, gp: 7, ep: 0, sp: 0, cp: 0})},
  stash: stashApi('fund', o), currency: {electrumEnabled: () => o.ep === true}, ...(o.embed ? {embed: {modes: ['fund', 'stash'], mount() {}}} : {})}});
const util = (o = {}) => ({active: true, api: {playerAccess: access(true), open: () => calls.push(['util.open']), stash: stashApi('util', o), currency: {electrumEnabled: () => o.ep === true}}});
const item = () => { const a = makeActor({items: [{id: 'rope', name: '[TEST] Rope', type: 'loot'}]}); a.items.get('rope').uuid = 'Actor.actor1.Item.rope'; return a; };

test('the stash provider is the Party Fund when it has a stash group, else an older Utilities, else the Party Fund (so a missing module reads as not active)', () => {
  installGlobals({user: users.owner, modules: {[FUND]: fund(), [UTIL]: util()}});
  assert.equal(stashModuleId(), FUND, 'both: the Party Fund (the Utilities group is only a forwarding shim)');
  installGlobals({user: users.owner, modules: {[UTIL]: util()}}); assert.equal(stashModuleId(), UTIL);
  installGlobals({user: users.owner, modules: {[FUND]: {active: true, api: {waiting: true}}, [UTIL]: util()}}); assert.equal(stashModuleId(), UTIL, 'a waiting Party Fund has no stash');
  installGlobals({user: users.owner, modules: {[FUND]: {...fund(), active: false}, [UTIL]: util()}}); assert.equal(stashModuleId(), UTIL, 'an inactive one does not count');
  installGlobals({user: users.owner, modules: {}}); assert.equal(stashModuleId(), FUND); assert.equal(stashProvider(), null);
});

test('the Stash card is the Party Fund\'s: its embed in stash mode, and its Open button opens the Items tab, not the purse', async () => {
  installGlobals({user: users.owner, modules: {[FUND]: fund({embed: true}), [UTIL]: util()}});
  const html = partyStashHtml(makeActor());
  assert.match(html, /data-partner="ashen-gate-party-fund" data-state="ok"[\s\S]*Stash<\/h3>/);
  assert.match(html, /data-agch-embed="ashen-gate-party-fund" data-mode="stash"/); assert.match(html, /data-agch-embed="ashen-gate-party-fund" data-mode="fund"/, 'and the purse card below it');
  assert.match(html, /data-action="partner-open" data-partner="ashen-gate-party-fund" data-ref="stash"/); assert.doesNotMatch(html, /Party stash|Utilities/);
  assert.ok(embedApi(FUND, 'stash'), 'the Party Fund embed offers stash mode');
  calls.length = 0; installGlobals({user: users.gm, modules: {[FUND]: fund(), [UTIL]: util()}});
  assert.equal((await openPartner(makeActor(), FUND, 'stash')).ok, true); assert.deepEqual(calls.at(-1), ['fund.stash.open']);
  assert.equal((await openPartner(makeActor(), FUND)).ok, true); assert.deepEqual(calls.at(-1), ['fund.open'], 'the purse card opens the window');
  installGlobals({user: users.gm, modules: {[UTIL]: util()}});
  assert.equal((await openPartner(makeActor(), UTIL, 'stash')).ok, true); assert.deepEqual(calls.at(-1), ['util.stash.open'], 'an older Utilities still opens its stash');
});

test('Move to stash goes to the Party Fund\'s deposit, never the Utilities shim; owner only; off for players when the stash is off', async () => {
  calls.length = 0; const actor = item();
  installGlobals({user: users.owner, modules: {[FUND]: fund(), [UTIL]: util()}});
  assert.equal(partyStashUsable(), true);
  assert.equal((await depositToParty(actor, 'rope', canEdit)).ok, true); assert.deepEqual(calls, [['fund.deposit', 'Actor.actor1.Item.rope']]);
  installGlobals({user: users.observer, modules: {[FUND]: fund()}});
  assert.match((await depositToParty(actor, 'rope', canEdit)).error, /don't own/); assert.equal(calls.length, 1);
  installGlobals({user: users.owner, modules: {[FUND]: fund({enabled: false})}}); assert.equal(partyStashUsable(), false, 'stash off for players');
  installGlobals({user: users.gm, modules: {[FUND]: fund({enabled: false})}}); assert.equal(partyStashUsable(), true, 'the GM always');
  installGlobals({user: users.owner, modules: {[FUND]: {active: true, api: {waiting: true}}}}); assert.equal(partyStashUsable(), false);
  const r = await depositToParty(actor, 'rope', canEdit); assert.equal(r.ok, false); assert.match(r.error, /Party Fund/);
});

test('the stash part\'s name and reason follow its provider; the purse part is the Party Fund\'s own', () => {
  installGlobals({user: users.gm, modules: {[FUND]: fund({enabled: false})}});
  assert.equal(PARTS.find(p => p.key === 'partyStash').partner, FUND); assert.equal(PARTS.find(p => p.key === 'partyStash').partnerLabel, 'Party Fund');
  assert.equal(hiddenReason('partyStash'), 'the stash is off in the Party Fund'); assert.equal(hiddenReason('partyFund'), null, 'the purse part does not follow the stash switch');
  installGlobals({user: users.gm, modules: {[UTIL]: util({enabled: false})}});
  assert.equal(PARTS.find(p => p.key === 'partyStash').partner, UTIL); assert.equal(hiddenReason('partyStash'), 'the stash is off in Utilities');
  installGlobals({user: users.gm, modules: {}});
  assert.equal(hiddenReason('partyStash'), 'Party Fund is not active');
  assert.equal(partForPartner(FUND), 'partyFund', 'the Party Fund id still means the purse part');
  installGlobals({user: users.owner, modules: {[FUND]: {...fund(), api: {...fund().api, playerAccess: access(false)}}}});
  assert.match(hiddenReason('partyStash'), /Player Access is off/); assert.equal(canSee('partyStash'), false);
  assert.deepEqual(PARTS.map(p => p.key).slice(2, 5), ['inventory', 'partyStash', 'partyFund'], 'saved visibility keys are unchanged');
});

test('electrum follows the Party Fund\'s switch first, an older Utilities\' second, and is null when neither offers one', () => {
  installGlobals({user: users.owner, modules: {[FUND]: fund({ep: true}), [UTIL]: util({ep: false})}});
  assert.equal(electrumEnabled(), true, 'the Party Fund wins (Utilities\' group is a forwarding shim)');
  installGlobals({user: users.owner, modules: {[FUND]: fund({ep: false})}}); assert.equal(electrumEnabled(), false); assert.equal(electrumHidden(), true);
  installGlobals({user: users.owner, modules: {[UTIL]: util({ep: true})}}); assert.equal(electrumEnabled(), true);
  installGlobals({user: users.owner, modules: {[FUND]: {active: true, api: {waiting: true}}}}); assert.equal(electrumEnabled(), null); assert.equal(electrumHidden(), false);
  installGlobals({user: users.owner, modules: {}}); assert.equal(electrumEnabled(), null);
});

test('with the Party Fund the stash summary lists its items and says nothing about a second purse', () => {
  installGlobals({user: users.owner, modules: {[FUND]: fund({items: [{id: 'a', name: '[TEST] Lamp', quantity: 2}]})}});
  const html = partyStashHtml(makeActor());
  assert.match(html, /\[TEST\] Lamp/); assert.match(html, /×2/);
  assert.equal((html.match(/Party purse: /g) ?? []).length <= 1, true);
});

test('a stash character is not a companion whichever module flagged it', () => {
  assert.equal(notACreature({flags: {[FUND]: {partyStash: true}}, type: 'npc'}), 'the stash');
  assert.equal(notACreature({flags: {[UTIL]: {partyStash: true}}, type: 'npc'}), 'the stash');
  assert.equal(notACreature({flags: {}, type: 'npc'}), '');
});

test('the Hub never reaches into another module\'s internals: only api groups, and the stash marker flag by name', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['partners.mjs', 'visibility.mjs']) {
    const src = readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(src, /from '\.\.\/\.\.\//, f); assert.doesNotMatch(src, /game\.settings\.get\('ashen-gate-(party-fund|utilities)'/, f);
  }
});
