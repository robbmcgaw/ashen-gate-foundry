import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented, ACTORS} from './fake-world.mjs';
import {outcomeProblems, buildOutcome, outcomeOf, outcomeView, searchItems, outstanding} from '../scripts/outcome.mjs';
import {normalizeConfig, configProblems} from '../scripts/rules.mjs';
import {StrictApplicationV2} from './strict-appv2.mjs';
globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {draftFrom, payloadFrom, OutcomeEditor} = await import('../scripts/outcome-app.mjs');
const {fundPurse, fundModuleName, createGifts} = await import('../scripts/gifts.mjs');
const {setupHtml} = await import('../scripts/view.mjs');

const POTION = {uuid: 'Item.potion0000000001', itemId: 'ITEM-POTION', name: '[TEST] Potion', quantity: 2, include: true};
const ROPE = {uuid: 'Compendium.test.items.Item.rope00000000001', itemId: null, name: '[TEST] Rope', quantity: 1, include: true};

/** A stand-in for the world: inventories per actor, an item catalogue, gold, and a party fund that can come and go. */
function world({fund = true} = {}) {
  const w = {inv: {A1: [], A2: []}, gp: {A1: 10, A2: 0}, fundGp: 0, fundOn: fund, missing: new Set(), calls: [], failFund: false};
  w.gifts = {
    async findItem(line) { return w.missing.has(line.uuid) ? {ok: false, reason: `${line.name} no longer exists in the world or its compendium.`} : {ok: true, name: line.name}; },
    async giveItem(actorId, line, grantKey) {
      if (!w.inv[actorId]) throw new Error('The character was not found.');
      if (w.inv[actorId].some(i => i.grantKey === grantKey)) return {already: true};
      const f = await w.gifts.findItem(line);
      if (!f.ok) throw new Error(f.reason);
      w.inv[actorId].push({name: line.name, quantity: line.quantity, grantKey}); w.calls.push(['item', actorId, line.name]);
      return {already: false};
    },
    async payCharacter(actorId, amount) { w.gp[actorId] += amount; w.calls.push(['gold', actorId, amount]); },
    fund: {available: () => w.fundOn, async pay(amount, reason) { if (w.failFund) throw new Error('There is no party stash yet.'); w.fundGp += amount; w.calls.push(['fund', amount, reason]); }},
  };
  return w;
}
async function resolved(t, outcome = {}, {actor = 'A1'} = {}) {
  const r = await t.p1.service.request({actorId: actor, activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.resolve(r.id, {text: '[TEST] You find things.', ...outcome});
  return r;
}

test('outcome checks: references only, whole numbers, no duplicates, fund rules', () => {
  assert.deepEqual(outcomeProblems({items: [POTION, ROPE], gold: {amount: 25, to: 'character'}}), []);
  assert.match(outcomeProblems({items: [{...POTION, uuid: ''}]})[0], /reference/);
  assert.match(outcomeProblems({items: [{...POTION, uuid: 'Item.<b>'}]})[0], /reference/);
  assert.match(outcomeProblems({items: [POTION, POTION]})[0], /twice/);
  assert.match(outcomeProblems({items: [{...POTION, quantity: 0}]})[0], /quantity/);
  assert.match(outcomeProblems({items: [{...POTION, quantity: 1.5}]})[0], /quantity/);
  assert.match(outcomeProblems({items: [{...POTION, itemId: 'bad id'}]})[0], /malformed/);
  assert.match(outcomeProblems({items: Array.from({length: 21}, (_, i) => ({...POTION, uuid: `Item.${i}`}))})[0], /up to 20/);
  assert.match(outcomeProblems({gold: {amount: 0, to: 'character'}})[0], /whole number/);
  assert.match(outcomeProblems({gold: {amount: 2.5, to: 'character'}})[0], /whole number/);
  assert.match(outcomeProblems({gold: {amount: 5, to: 'bank'}})[0], /where the gold goes/);
  assert.match(outcomeProblems({gold: {amount: 5, to: 'fund'}}, {payFund: false, fundAvailable: true})[0], /is off/);
  assert.match(outcomeProblems({gold: {amount: 5, to: 'fund'}}, {payFund: true, fundAvailable: false})[0], /Party Fund/);
  assert.deepEqual(outcomeProblems({gold: {amount: 5, to: 'fund'}}, {payFund: true, fundAvailable: true}), []);
  assert.deepEqual(outcomeProblems({}), [], 'text-only is fine');
});

test('resolving stores references and quantities only, keeps keys, and old results read as having no outcome', async () => {
  const t = await presented(makeTable({gifts: world().gifts}));
  const r = await resolved(t, {items: [POTION, ROPE], gold: {amount: 30, to: 'character'}});
  const stored = Object.values(t.settings.state.periods).flatMap(p => Object.values(p.requests)).find(x => x.id === r.id).result;
  assert.deepEqual(Object.keys(stored.items[0]).sort(), ['error', 'given', 'include', 'itemId', 'key', 'name', 'quantity', 'uuid']);
  assert.deepEqual(stored.gold, {amount: 30, to: 'character'});
  assert.equal(stored.goldGiven, false);
  const keys = stored.items.map(i => i.key);
  await t.gm.service.resolve(r.id, {text: 'again', items: [{...ROPE, quantity: 3}, POTION]});
  const again = outcomeOf(Object.values(t.settings.state.periods).flatMap(p => Object.values(p.requests)).find(x => x.id === r.id).result);
  assert.equal(again.items.find(i => i.uuid === POTION.uuid).key, keys[0]);
  assert.equal(again.items.find(i => i.uuid === ROPE.uuid).quantity, 3);
  await t.gm.service.resolve(r.id, {text: 'text only keeps what was attached'});
  assert.equal(outcomeOf(Object.values(t.settings.state.periods).flatMap(p => Object.values(p.requests)).find(x => x.id === r.id).result).items.length, 2);
  assert.deepEqual(outcomeOf({text: 'old', released: true}), {items: [], gold: null, goldGiven: false, goldError: ''});
  await assert.rejects(t.gm.service.resolve(r.id, {text: 'x', items: [{...POTION, quantity: 0}]}), /quantity/);
});

test('release adds the ticked items and the gold to the character, once, with a chat line and the pop-up', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  const r = await resolved(t, {items: [POTION, {...ROPE, include: false}], gold: {amount: 30, to: 'character'}});
  assert.deepEqual(w.inv.A1, [], 'nothing reaches the character before release');
  assert.equal(t.p1.service.model().results.length, 0);
  assert.deepEqual(t.p1.service.model().queue ?? [], []);
  await t.gm.service.release();
  assert.deepEqual(w.inv.A1.map(i => [i.name, i.quantity]), [['[TEST] Potion', 2]]);
  assert.equal(w.gp.A1, 40);
  const line = t.chat.find(c => /Received/.test(c.html));
  assert.match(line.html, /\[TEST\] Potion x2, 30 gp/);
  assert.ok(line.whisper.includes('gm1') && line.whisper.includes('p1') && !line.whisper.includes('p2'), 'GM and the owner only');
  await new Promise(res => setTimeout(res, 5));
  const pop = t.p1.pushes.find(p => p.kind === 'result').payload;
  assert.deepEqual(pop.outcome.items, [{name: '[TEST] Potion', quantity: 2}]);
  assert.equal(pop.outcome.goldText, '30 gp');
  const mine = t.p1.service.model().results[0];
  assert.equal(mine.outcome.items.length, 1);
  assert.match(mine.outcome.goldText, /30 gp/);
  const gmView = t.gm.service.model().toRelease;
  assert.deepEqual(gmView, [], 'released results leave the not-released list');
  assert.equal(outcomeView(t.settings.state.periods[t.settings.state.activeId].requests[r.id].result, {gm: true, released: true}).items[1].state, 'Left out');
});

test('releasing twice, or delivering again, never gives anything twice', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  await resolved(t, {items: [POTION], gold: {amount: 5, to: 'character'}});
  await t.gm.service.release();
  assert.deepEqual(await t.gm.service.release(), []);
  assert.deepEqual(await t.gm.service.deliver(), []);
  await Promise.all([t.gm.service.deliver(), t.gm.service.deliver()]);
  assert.equal(w.inv.A1.length, 1);
  assert.equal(w.gp.A1, 15);
  assert.equal(t.chat.filter(c => /Received/.test(c.html)).length, 1);
});

test('if the saved mark was lost the grant tag on the character still stops a second copy', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  const r = await resolved(t, {items: [POTION]});
  await t.gm.service.release();
  const req = t.settings.state.periods[t.settings.state.activeId].requests[r.id];
  req.result.items[0].given = false; // the world kept the item but the mark was lost
  assert.equal(t.gm.service.model().outstanding, 1);
  await t.gm.service.deliver();
  assert.equal(w.inv.A1.length, 1, 'no second copy');
  assert.equal(t.gm.service.model().outstanding, 0);
});

test('a missing item is reported plainly, the other items still arrive, and a retry gives only what is left', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  w.missing.add(POTION.uuid);
  await resolved(t, {items: [POTION, ROPE], gold: {amount: 7, to: 'character'}});
  await t.gm.service.release();
  const rep = await t.gm.service.lastDelivery();
  assert.equal(rep[0].complete, false);
  const bad = rep[0].lines.filter(l => !l.ok);
  assert.equal(bad.length, 1);
  assert.match(bad[0].reason, /\[TEST\] Potion no longer exists/);
  assert.deepEqual(w.inv.A1.map(i => i.name), ['[TEST] Rope']);
  assert.equal(w.gp.A1, 17);
  assert.equal(t.gm.service.model().outstanding, 1);
  assert.match(outcomeView(Object.values(t.settings.state.periods[t.settings.state.activeId].requests)[0].result, {gm: true, released: true}).items[0].state, /Not given: .*no longer exists/);
  assert.equal(t.p1.service.model().results[0].outcome.items.length, 1, 'the player sees only what arrived');
  w.missing.clear();
  const again = await t.gm.service.deliver();
  assert.equal(again[0].complete, true);
  assert.deepEqual(w.inv.A1.map(i => i.name).sort(), ['[TEST] Potion', '[TEST] Rope']);
  assert.equal(w.gp.A1, 17, 'the gold was not paid twice');
  assert.equal(w.inv.A1.filter(i => i.name === '[TEST] Rope').length, 1);
});

test('a character that no longer exists is reported for every line and nothing is half applied', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  await resolved(t, {items: [POTION], gold: {amount: 5, to: 'character'}});
  const saved = ACTORS.A1; delete ACTORS.A1;
  try {
    await t.gm.service.release();
    const rep = await t.gm.service.lastDelivery();
    assert.deepEqual(rep[0].lines.map(l => [l.ok, l.reason]), [[false, 'The character no longer exists.'], [false, 'The character no longer exists.']]);
    assert.deepEqual(w.calls, []);
  } finally { ACTORS.A1 = saved; }
  await t.gm.service.deliver();
  assert.equal(w.inv.A1.length, 1);
});

test('gold paths: character, party fund with the Party Fund and the setting, and every refusal', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  const r1 = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r1.id, {});
  await assert.rejects(t.gm.service.resolve(r1.id, {text: 'x', gold: {amount: 5, to: 'fund'}}), /Paying into the party fund is off/);
  assert.equal(t.gm.service.model().settings.fundAvailable, true);
  await t.gm.service.saveConfig({outcomes: {payFund: true}});
  w.fundOn = false;
  assert.equal(t.gm.service.model().settings.fundAvailable, false);
  await assert.rejects(t.gm.service.resolve(r1.id, {text: 'x', gold: {amount: 5, to: 'fund'}}), /Party Fund/);
  w.fundOn = true;
  await t.gm.service.resolve(r1.id, {text: 'x', gold: {amount: 5, to: 'fund'}});
  w.fundOn = false; // the Party Fund is switched off before release
  await t.gm.service.release();
  const rep = await t.gm.service.lastDelivery();
  assert.match(rep[0].lines[0].reason, /Party Fund is not active/);
  assert.equal(w.fundGp, 0);
  w.fundOn = true; w.failFund = true;
  await t.gm.service.deliver();
  assert.match((await t.gm.service.lastDelivery())[0].lines[0].reason, /no party stash/);
  w.failFund = false;
  await t.gm.service.deliver();
  assert.equal(w.fundGp, 5);
  assert.match(w.calls.at(-1)[2], /Downtime: Working for \[TEST\] Mira/);
  await t.gm.service.deliver();
  assert.equal(w.fundGp, 5, 'once');
  assert.match(t.p1.service.model().results[0].outcome.goldText, /5 gp to the party fund/);
  // GM setting off at delivery time
  const w2 = world(), t2 = await presented(makeTable({gifts: w2.gifts}));
  await t2.gm.service.saveConfig({outcomes: {payFund: true}});
  await resolved(t2, {gold: {amount: 9, to: 'fund'}});
  await t2.gm.service.saveConfig({outcomes: {payFund: false}});
  await t2.gm.service.release();
  assert.match((await t2.gm.service.lastDelivery())[0].lines[0].reason, /off in GM Setup/);
  assert.equal(w2.fundGp, 0);
});

test('without the Party Fund (no gifts adapter at all) Downtime still resolves and releases text; fund is unavailable; items say why they were not given', async () => {
  const t = await presented(makeTable());
  assert.equal(t.gm.service.model().settings.fundAvailable, false);
  const r = await resolved(t, {items: [POTION]});
  await t.gm.service.release();
  const rep = await t.gm.service.lastDelivery();
  assert.match(rep[0].lines[0].reason, /not available here/);
  assert.equal(t.p1.service.model().results[0].result, '[TEST] You find things.');
  void r;
});

test('only the GM can attach, release, deliver or read the report', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {});
  for (const fn of [() => t.p1.service.resolve(r.id, {text: 'x', items: [POTION]}), () => t.p1.service.deliver(), () => t.p1.service.lastDelivery(), () => t.p1.service.saveConfig({outcomes: {payFund: true}})]) await assert.rejects(fn(), /Only the GM/);
  await t.gm.service.resolve(r.id, {text: 'x', items: [POTION]});
  const pv = t.p1.service.model();
  assert.equal(JSON.stringify(pv).includes('Item.potion0000000001'), false, 'no item reference reaches a player before release');
  assert.equal(pv.outstanding, 0);
  assert.deepEqual(w.calls, []);
});

test('config: payFund defaults off, is validated, and old worlds read the default', () => {
  assert.equal(normalizeConfig({}).outcomes.payFund, false);
  assert.equal(normalizeConfig({outcomes: {payFund: 'yes'}}).outcomes.payFund, false);
  assert.match(configProblems({...normalizeConfig({}), outcomes: {payFund: 1}})[0], /Pay gold/);
});

test('search over the world items: name match, starts-with first, limit, no throw on junk', () => {
  const list = [{uuid: 'a', name: 'Rope, Hempen'}, {uuid: 'b', name: 'Climbing rope'}, {uuid: 'c', name: 'Potion'}, {name: 'no uuid rope'}, null];
  assert.deepEqual(searchItems(list, 'ROPE').map(i => i.uuid), ['a', 'b']);
  assert.deepEqual(searchItems(list, ''), []);
  assert.equal(searchItems(list, 'rope', {limit: 1}).length, 1);
  assert.deepEqual(searchItems(null, 'x'), []);
});

test('the editor: drafts from a request, quantities merge, unticking is kept, the payload is references only', async () => {
  const w = world(), t = await presented(makeTable({gifts: w.gifts}));
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {});
  const view = t.gm.service.model().queue[0];
  let saved = null;
  const ed = new OutcomeEditor({service: t.gm.service, request: view, done: v => { saved = v; }, items: () => [{uuid: POTION.uuid, name: POTION.name, type: 'consumable', itemId: POTION.itemId}]});
  ed.render = async () => ed;
  ed.draft.text = '[TEST] Done.';
  await ed.dispatch('item-add', {uuid: POTION.uuid});
  await ed.dispatch('item-add', {uuid: POTION.uuid});
  assert.equal(ed.draft.items.length, 1);
  assert.equal(ed.draft.items[0].quantity, '2');
  ed.draft.goldAmount = '12';
  ed.draft.items[0].include = false;
  assert.deepEqual(payloadFrom(ed.draft, false), {text: '[TEST] Done.', items: [{uuid: POTION.uuid, itemId: 'ITEM-POTION', name: POTION.name, quantity: 2, include: false}], gold: {amount: 12, to: 'character'}, chargeCost: true});
  ed.draft.goldAmount = '2.5';
  await ed.dispatch('outcome-save');
  assert.match(ed.error, /whole number/);
  assert.equal(saved, null);
  ed.draft.goldAmount = '';
  await ed.dispatch('outcome-save');
  assert.equal(saved, true);
  const back = draftFrom(t.gm.service.model().toRelease[0]);
  assert.equal(back.items[0].include, false);
  assert.equal(back.items[0].uuid, POTION.uuid);
});

test('the party fund is used only through a public purse API, only when active: Party Fund first, Utilities\' older one second', async () => {
  const mk = (pf, ut) => ({modules: {get: id => (id === 'ashen-gate-party-fund' ? pf : id === 'ashen-gate-utilities' ? ut : undefined)}});
  const api = calls => ({purse: {adjust: async a => { calls.push(a); }}});
  assert.equal(fundPurse(mk(undefined, undefined)), null);
  assert.equal(fundPurse(mk({active: false, api: {purse: {adjust() {}}}}, {active: false, api: {purse: {adjust() {}}}})), null);
  assert.equal(fundPurse(mk({active: true, api: {}}, {active: true, api: {}})), null);
  // Only the Party Fund: Downtime pays through it.
  const pfCalls = [];
  const g = createGifts({game: mk({active: true, api: api(pfCalls)}, undefined)});
  assert.equal(g.fund.available(), true);
  await g.fund.pay(8, 'Downtime: Working');
  assert.deepEqual(pfCalls, [{coin: 'gp', op: 'add', amount: 8, reason: 'Downtime: Working'}]);
  // Only Utilities' older api (up to 0.48.1): the same call works.
  const utCalls = [];
  const legacy = createGifts({game: mk(undefined, {active: true, api: api(utCalls)})});
  assert.equal(legacy.fund.available(), true);
  await legacy.fund.pay(2, 'Downtime: Crafting');
  assert.deepEqual(utCalls, [{coin: 'gp', op: 'add', amount: 2, reason: 'Downtime: Crafting'}]);
  // Both active: the Party Fund wins and Utilities is not touched.
  const a = [], b = [];
  await createGifts({game: mk({active: true, api: api(a)}, {active: true, api: api(b)})}).fund.pay(1, 'x');
  assert.deepEqual([a.length, b.length], [1, 0]);
  // A Party Fund that is installed but inactive falls back to an active Utilities.
  const c = [];
  await createGifts({game: mk({active: false, api: api([])}, {active: true, api: api(c)})}).fund.pay(1, 'y');
  assert.equal(c.length, 1);
  const off = createGifts({game: mk(undefined, undefined)});
  assert.equal(off.fund.available(), false);
  await assert.rejects(off.fund.pay(1, 'x'), /not active/);
});

test('the Foundry adapter: gold added to the character, a character without gold is reported, a grant tag stops a repeat', async () => {
  const actor = {id: 'A1', name: '[TEST] Mira', system: {currency: {gp: 4}}, items: [], async update(d) { this.system.currency.gp = d['system.currency.gp']; }};
  const bare = {id: 'A9', name: '[TEST] Nogold', system: {}, items: [], async update() {}};
  const game = {actors: {get: id => ({A1: actor, A9: bare})[id]}, modules: {get: () => undefined}};
  const g = createGifts({game});
  await g.payCharacter('A1', 6);
  assert.equal(actor.system.currency.gp, 10);
  await assert.rejects(g.payCharacter('A9', 1), /no gold/);
  await assert.rejects(g.payCharacter('A404', 1), /not found/);
  actor.items.push({flags: {'ashen-gate-downtime': {outcome: {grantKey: 'DT-REQ-0001:I1'}}}});
  assert.deepEqual(await g.giveItem('A1', {uuid: 'x', name: 'x', quantity: 1}, 'DT-REQ-0001:I1'), {already: true});
});

test('outstanding(): true only while something chosen has not arrived', () => {
  const r = {items: [{key: 'I1', uuid: 'u', name: 'n', quantity: 1, include: true, given: false}], gold: null};
  assert.equal(outstanding(r), true);
  assert.equal(outstanding({items: [{...r.items[0], given: true}]}), false);
  assert.equal(outstanding({items: [{...r.items[0], include: false}]}), false);
  assert.equal(outstanding({items: [], gold: {amount: 3, to: 'character'}, goldGiven: false}), true);
  assert.equal(outstanding({}), false);
  assert.equal(buildOutcome({items: undefined, gold: undefined}, {}).items.length, 0);
});

test('GM Setup names the module whose purse is really used, never a stale one', () => {
  const mk = (pf, ut) => ({modules: {get: id => (id === 'ashen-gate-party-fund' ? pf : id === 'ashen-gate-utilities' ? ut : undefined)}});
  const on = {active: true, api: {purse: {adjust() {}}}};
  assert.equal(fundModuleName(mk(on, undefined)), 'Ashen Gate | Party Fund');
  assert.equal(fundModuleName(mk(on, on)), 'Ashen Gate | Party Fund');
  assert.equal(fundModuleName(mk(undefined, on)), 'Ashen Gate | Utilities');
  assert.equal(fundModuleName(mk(undefined, undefined)), null);
  const html = name => setupHtml({model: {settings: {fundAvailable: true, fundName: name}}, setupDraft: normalizeConfig({}), subtab: 'periods', setupErrors: []});
  assert.match(html('Ashen Gate | Party Fund'), /party purse of Ashen Gate \| Party Fund\./);
  assert.doesNotMatch(html('Ashen Gate | Party Fund'), /Utilities/);
  assert.match(html('Ashen Gate | Utilities'), /party purse of Ashen Gate \| Utilities\./);
});
