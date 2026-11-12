/** F2 "Charge the cost" (Robb Q1-Q3): coins, the payer, once at release, never twice, warned not blocked, Party Fund absent, saved data. Synthetic [TEST] data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable} from './fake-world.mjs';
import {planCoinPayment, valueCp, costAtRelease, costView, coinsText} from '../scripts/cost.mjs';
import {createGifts} from '../scripts/gifts.mjs';
import {readState, migrateResults} from '../scripts/ops.mjs';
import {createGmActions} from '../scripts/gm-actions.mjs';
import {windowHtml, popupHtml} from '../scripts/view.mjs';
import {outcomeEditorHtml} from '../scripts/outcome-view.mjs';
import {draftFrom, payloadFrom} from '../scripts/outcome-app.mjs';

const tick = () => new Promise(r => setTimeout(r, 5));
// A DialogV2 stand-in that answers with what the test queued, and records what it was asked.
const asked = [];
let answers = [];
class FakeDialog { static async wait(o) { asked.push(o); return answers.shift(); } }
globalThis.foundry = {applications: {api: {DialogV2: FakeDialog}}};

test('coins: gold first, then smaller coins, then the smallest larger coin, change back largest first; never below 0', () => {
  assert.deepEqual(planCoinPayment({gp: 200}, 15000).pay, {cp: 0, sp: 0, ep: 0, gp: 150, pp: 0});
  const mixed = planCoinPayment({gp: 3, sp: 25, cp: 4}, 512);
  assert.deepEqual([mixed.pay.gp, mixed.pay.sp, mixed.pay.cp], [3, 21, 2]);
  const change = planCoinPayment({pp: 2, gp: 1}, 1500);
  assert.equal(change.ok, true);
  assert.deepEqual(change.after, {cp: 0, sp: 0, ep: 0, gp: 6, pp: 0}, '2 pp and 1 gp pay 15 gp and get 5 gp back... from 21 gp held, 6 gp are left');
  assert.equal(change.paid, '2 pp');
  assert.equal(change.change, '5 gp');
  const ep = planCoinPayment({ep: 3}, 100);
  assert.deepEqual([ep.pay.ep, ep.back.gp, ep.back.sp], [2, 0, 0], 'electrum pays, change never comes in electrum');
  assert.deepEqual(planCoinPayment({gp: 10}, 15000), {ok: false, heldCp: 1000, error: 'short'});
  assert.equal(planCoinPayment(null, 100).ok, false);
  assert.equal(planCoinPayment({gp: '7', sp: -3, cp: 'x'}, 700).ok, true, 'odd stored values read as whole coins or 0');
  for (let i = 0; i < 300; i++) {
    const hold = {pp: i % 4, gp: (i * 7) % 13, ep: i % 3, sp: (i * 5) % 17, cp: (i * 11) % 23}, amount = (i * 37) % (valueCp(hold) + 1);
    const p = planCoinPayment(hold, amount);
    assert.equal(p.ok, true);
    assert.equal(valueCp(hold) - valueCp(p.after), amount, `exact value moved for ${JSON.stringify(hold)} paying ${amount} cp`);
    assert.ok(Object.values(p.after).every(n => n >= 0));
  }
});

test('the cost record at release: due, the GM decides (nothing), unticked, no gold', () => {
  assert.equal(costAtRelease({gold: 150, pay_source: 'character', result: {}}).state, 'due');
  assert.equal(costAtRelease({gold: 150, pay_source: 'gm', result: {}}).state, 'gm');
  assert.equal(costAtRelease({gold: 150, pay_source: 'party_stash', result: {chargeCost: false}}).state, 'waived');
  assert.equal(costAtRelease({gold: null, pay_source: 'character', result: {}}).state, 'none');
  assert.equal(costView({status: 'approved', gold: 150, pay_source: 'character', result: {}}, {gm: false}), null, 'a player reads nothing before release');
});

/** A world with dnd5e coins on each character and (optionally) Ashen Gate | Party Fund's purse, through the real gifts. */
function coinWorld({fund = true, wallets = {A1: {gp: 200}, A2: {gp: 5}}} = {}) {
  const updates = [], adjusts = [];
  const actor = (id, name) => ({id, name, system: {currency: {pp: 0, gp: 0, ep: 0, sp: 0, cp: 0, ...wallets[id]}}, items: [],
    async update(patch) { updates.push([id, patch]); for (const [k, v] of Object.entries(patch)) this.system.currency[k.split('.').at(-1)] = v; }});
  const actors = new Map([['A1', actor('A1', '[TEST] Mira')], ['A2', actor('A2', '[TEST] Bram')]]);
  const purseCoins = {pp: 1, gp: 2, ep: 0, sp: 0, cp: 0};
  const purse = {totals: () => ({...purseCoins}), async adjust({coin, op, amount, reason}) {
    adjusts.push({coin, op, amount, reason});
    if (op === 'remove' && purseCoins[coin] < amount) throw new Error(`The party purse has ${purseCoins[coin]} ${coin}, fewer than ${amount} ${coin}.`);
    purseCoins[coin] += op === 'add' ? amount : -amount;
  }};
  const modules = new Map(fund ? [['ashen-gate-party-fund', {active: true, api: {purse}}]] : []);
  const gifts = createGifts({game: {actors, modules}});
  return {gifts, actors, updates, adjusts, purseCoins, coins: id => actors.get(id).system.currency};
}

/** A presented downtime with Scribing (150 gp for a level-3 spell, free text) and Working, the GM writing for one GM client. */
async function costTable(opts = {}) {
  const w = coinWorld(opts);
  const t = makeTable({gifts: w.gifts});
  await t.gm.service.seedLibrary();
  await t.gm.service.saveConfig({intervals: {short: 1, long: 2}});
  await t.gm.service.createPeriod({type: 'extended', extendedDays: 7, activities: ['DT-ACT-SCRIBING', 'DT-ACT-WORKING'], participants: ['A1', 'A2']});
  await t.gm.service.presentPeriod();
  return {t, w};
}
const stored = (t, id) => Object.values(t.settings.state.periods).flatMap(p => Object.values(p.requests)).find(r => r.id === id);
async function scribed(t, {actorId = 'A1', owner = t.p1, pay} = {}) {
  const r = await owner.service.request({actorId, activityId: 'DT-ACT-SCRIBING', start: 1, spell: '[TEST] Blaze', level: 3});
  await t.gm.service.approve(r.id, pay ? {pay_source: pay} : {});
  await t.gm.service.resolve(r.id, {text: '[TEST] Copied.'});
  return r.id;
}

test('F2: the character pays at release, once: a repeated release, Settle outstanding… and an edit never charge again; the request and the Log record it', async () => {
  const {t, w} = await costTable({wallets: {A1: {pp: 10, gp: 60}, A2: {gp: 5}}});
  const id = await scribed(t);
  assert.equal(w.updates.length, 0, 'nothing is taken before release');
  await t.gm.service.release();
  assert.deepEqual(w.coins('A1'), {pp: 1, gp: 0, ep: 0, sp: 0, cp: 0}, '160 gp held: the gold goes first, then 9 pp, in one update');
  assert.equal(w.updates.length, 1);
  assert.deepEqual(stored(t, id).result.cost, {state: 'taken', amount: 150, from: 'character', paid: '9 pp 60 gp', error: '', at: stored(t, id).result.cost.at});
  await t.gm.service.release([id]);
  await t.gm.service.release();
  assert.deepEqual(await t.gm.service.deliver(), []);
  await assert.rejects(t.gm.service.resolve(id, {text: '[TEST] Edited.'}), /already been released/);
  assert.equal(w.updates.length, 1, 'never charged twice');
  assert.ok(t.gm.service.model().log.some(e => e.text === '[TEST] Mira paid 150 gp for Scribing.'));
  assert.ok(t.p1.service.model().log.some(e => e.text === '[TEST] Mira paid 150 gp for Scribing.'), 'the owner sees what was taken');
  assert.ok(t.p2.service.model().log.every(e => !/Mira/.test(e.text)), 'another player does not');
  await tick();
  const pop = t.p1.pushes.find(p => p.kind === 'result').payload;
  assert.match(popupHtml(pop), /Cost: 150 gp paid by \[TEST\] Mira \(9 pp 60 gp\)\./);
  assert.match(t.chat.at(-1).html, /Paid: 150 gp from \[TEST\] Mira \(9 pp 60 gp\)/);
});

test('F2: a payer who cannot afford it: the GM is warned, the release is not blocked, the player reads why, and Settle or Waive finish it', async () => {
  const {t, w} = await costTable({wallets: {A1: {gp: 10}, A2: {gp: 5}}});
  const id = await scribed(t);
  const notes = [];
  const actions = createGmActions({service: t.gm.service, notify: (k, m) => notes.push([k, m])});
  assert.deepEqual(await t.gm.service.costPreview(), [{requestId: id, actorName: '[TEST] Mira', name: 'Scribing', amount: 150, from: 'character', payer: '[TEST] Mira', short: true, holds: '10 gp'}]);
  assert.equal(await t.gm.service.payerNote(id), '[TEST] Mira has 10 gp.');
  // Release results: the confirmation names the cost and the shortfall; the GM confirms; the release goes ahead.
  answers = [true];
  assert.equal(await actions.release(), true);
  assert.match(asked.at(-1).content, /Costs taken now: 150 gp from \[TEST\] Mira \(Scribing\): has 10 gp, not enough\. It is released anyway and the cost stays outstanding\./);
  const stillReleased = stored(t, id);
  assert.equal(stillReleased.result.released, true, 'not blocked');
  assert.equal(stillReleased.result.cost.state, 'due');
  assert.equal(stillReleased.result.cost.error, '[TEST] Mira has 10 gp of 150 gp.');
  assert.deepEqual(w.coins('A1').gp, 10, 'nothing was taken');
  const rep = await t.gm.service.lastDelivery();
  assert.deepEqual(rep[0].lines.map(l => [l.kind, l.ok, l.reason]), [['cost', false, '[TEST] Mira has 10 gp of 150 gp.']]);
  assert.ok(notes.some(([k, m]) => k === 'warn' && m === '[TEST] Mira: the cost (150 gp from [TEST] Mira) was not taken. [TEST] Mira has 10 gp of 150 gp. The result is released anyway. Use Settle outstanding… to try again, or Waive the cost….'));
  // Shown to the GM (Requests, not settled) and said in the player's result.
  const gmHtml = windowHtml({version: 'x', tab: 'requests', model: t.gm.service.model(), unreleased: 0, drafts: [], form: {}, dirty: false});
  assert.match(gmHtml, /Released, not settled/);
  assert.match(gmHtml, /Cost: 150 gp from \[TEST\] Mira, not taken: \[TEST\] Mira has 10 gp of 150 gp/);
  assert.match(gmHtml, /Waive the cost…/); assert.match(gmHtml, /Settle outstanding…/);
  const mine = t.p1.service.model().results[0];
  assert.equal(mine.cost.text, 'Cost: 150 gp from [TEST] Mira, not taken: [TEST] Mira has 10 gp of 150 gp');
  assert.equal(t.p2.service.model().results.length, 0);
  // Mira finds the gold; Settle outstanding… takes it, once.
  w.coins('A1').gp = 400;
  answers = [true];
  assert.equal(await actions.deliver(), true);
  assert.match(asked.at(-1).window.title, /Settle 1 result\?/);
  await t.gm.service.deliver();
  assert.equal(w.coins('A1').gp, 250);
  assert.equal(stored(t, id).result.cost.state, 'taken');
  assert.equal(t.gm.service.model().outstanding, 0);
  await assert.rejects(t.gm.service.waiveCost(id), /no cost waiting/);
});

test('F2: Waive the cost… lets an unaffordable cost go for good; only the GM can', async () => {
  const {t, w} = await costTable({wallets: {A1: {gp: 0}, A2: {gp: 5}}});
  const id = await scribed(t);
  await t.gm.service.release();
  await assert.rejects(t.p1.service.waiveCost(id), /Only the GM/);
  answers = [true];
  assert.equal(await createGmActions({service: t.gm.service}).waive(id), true);
  assert.equal(asked.at(-1).window.title, 'Waive the cost of Scribing for [TEST] Mira?');
  assert.equal(asked.at(-1).buttons[1].label, 'Waive the cost');
  w.coins('A1').gp = 1000;
  await t.gm.service.deliver();
  assert.equal(w.coins('A1').gp, 1000);
  assert.equal(t.p1.service.model().results[0].cost.text, 'Cost: 150 gp, not charged');
  assert.ok(t.p1.service.model().log.some(e => /the 150 gp for Scribing is not charged/.test(e.text)));
});

test('F2: the party fund pays through Party Fund\'s purse API, making change; without Party Fund the cost waits with the reason', async () => {
  const {t, w} = await costTable({wallets: {A1: {gp: 0}, A2: {gp: 0}}});
  const r = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {gold: 5, pay_source: 'party_stash'});
  await t.gm.service.resolve(r.id, {text: '[TEST] Paid by the party.'});
  await t.gm.service.release();
  assert.deepEqual(w.adjusts, [{coin: 'pp', op: 'remove', amount: 1, reason: 'Downtime: Working for [TEST] Bram'}, {coin: 'gp', op: 'add', amount: 5, reason: 'Downtime: Working for [TEST] Bram'}],
    'the purse holds 1 pp and 2 gp: it pays 1 pp and gets 5 gp back (the coins that only go out and back again are not moved)');
  assert.deepEqual(w.purseCoins, {pp: 0, gp: 7, ep: 0, sp: 0, cp: 0});
  assert.equal(stored(t, r.id).result.cost.state, 'taken');
  assert.ok(t.p2.service.model().log.some(e => e.text === 'The party fund paid 5 gp for [TEST] Bram: Working.'));
  await t.gm.service.deliver();
  assert.equal(w.adjusts.length, 2, 'never twice');

  const none = await costTable({fund: false});
  const r2 = await none.t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await none.t.gm.service.approve(r2.id, {gold: 5, pay_source: 'party_stash'});
  await none.t.gm.service.resolve(r2.id, {text: '[TEST] No fund.'});
  await none.t.gm.service.release();
  assert.equal(stored(none.t, r2.id).result.released, true);
  assert.equal(stored(none.t, r2.id).result.cost.error, 'Ashen Gate | Party Fund is not active, so the party fund cannot pay.');
  assert.equal(none.w.coins('A2').gp, 5, 'the character is not charged instead');
  assert.equal(await none.t.gm.service.payerNote(r2.id), null);
  assert.equal(none.t.gm.service.model().outstanding, 1);
});

test('F2: "The GM decides who pays" takes nothing; a request with no gold takes nothing', async () => {
  const {t, w} = await costTable();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {gold: 20, pay_source: 'gm'});
  const r2 = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r2.id, {});
  for (const id of [r.id, r2.id]) await t.gm.service.resolve(id, {text: '[TEST] Done.'});
  await t.gm.service.release();
  assert.equal(w.updates.length + w.adjusts.length, 0);
  assert.equal(t.p1.service.model().results[0].cost.text, 'Cost: 20 gp, not charged');
  assert.equal(t.p2.service.model().results[0].cost, null);
  assert.equal(t.gm.service.model().outstanding, 0);
});

test('Q2 and Q3: Scribing from your own scroll costs the same gold; a failed check still spends it unless the GM unticks Charge the cost', async () => {
  const sources = {
    options: async (kind, actorId, opts) => ({kind, mode: 'compendium', spells: [{uuid: 'C.s.blaze', name: '[TEST] Blaze', level: 3, scrollId: 'SCROLL1'}].filter(x => x.level <= opts.run)}),
    checkFor: () => ({options: [{kind: 'skill', key: 'arc', label: 'Arcana'}], selected: 0}), rollCheck: async () => 3,
  };
  const w = coinWorld({wallets: {A1: {gp: 1000}, A2: {gp: 1000}}});
  const t = makeTable({gifts: w.gifts, sources});
  await t.gm.service.seedLibrary();
  await t.gm.service.createPeriod({type: 'extended', extendedDays: 7, activities: ['DT-ACT-SCRIBING'], participants: ['A1', 'A2']});
  await t.gm.service.presentPeriod();
  const scroll = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.blaze', useScroll: true});
  assert.deepEqual([scroll.span, scroll.gold, scroll.check], [3, 150, null], 'the same days and gold, no check');
  const failed = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.blaze', useScroll: false});
  for (const id of [scroll.id, failed.id]) await t.gm.service.approve(id, {});
  await t.gm.service.roll(failed.id);
  assert.equal(t.gm.service.model().queue.find(r => r.id === failed.id).check.success, false);
  // The editor says the gold is still spent, and shows the box ticked.
  const view = t.gm.service.model().queue.find(r => r.id === failed.id);
  const html = outcomeEditorHtml({request: view, draft: draftFrom(view), hits: [], canFund: false, error: '', dirty: false});
  assert.match(html, /<input type="checkbox" data-bind="chargeCost" checked> Charge the cost/);
  assert.match(html, /The check did not succeed: the gold is still spent unless you untick this\./);
  await t.gm.service.resolve(scroll.id, {text: '[TEST] From the scroll.'});
  await t.gm.service.resolve(failed.id, {text: '[TEST] The ink ran.'});
  await t.gm.service.release();
  assert.equal(w.coins('A1').gp, 850, 'the scroll scribing is charged');
  assert.equal(w.coins('A2').gp, 850, 'the failed check is charged (Q3)');

  // The GM unticks it in Write result… for a second failed attempt: nothing is taken, and an edit without the box keeps the choice.
  const again = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-SCRIBING', start: 4, spellUuid: 'C.s.blaze', useScroll: false});
  await t.gm.service.approve(again.id, {});
  await t.gm.service.roll(again.id);
  const draft = {...draftFrom(t.gm.service.model().queue.find(r => r.id === again.id)), text: '[TEST] Ruined again.', chargeCost: false};
  await t.gm.service.resolve(again.id, payloadFrom(draft, false));
  await t.gm.service.resolve(again.id, {text: '[TEST] Ruined again, reworded.'});
  assert.match(windowHtml({version: 'x', tab: 'requests', model: t.gm.service.model(), unreleased: 1, drafts: [], form: {}, dirty: false}), /Cost: 150 gp from \[TEST\] Bram: not charged/);
  await assert.rejects(t.gm.service.resolve(again.id, {text: '[TEST] x', chargeCost: 'no'}), /Charge the cost must be on or off/);
  await t.gm.service.release();
  assert.equal(w.coins('A2').gp, 850);
  assert.equal(t.p2.service.model().results.find(r => r.id === again.id).cost.text, 'Cost: 150 gp, not charged');
});

test('F2 saved data: a result released before costs were charged is never charged, however often it is settled (re-runnable migration)', async () => {
  const {t, w} = await costTable({wallets: {A1: {gp: 1000}, A2: {gp: 1000}}});
  const id = await scribed(t);
  // What 0.5.2 saved: released, an outstanding item, and no cost record.
  const old = structuredClone(t.settings.state);
  const r = Object.values(old.periods)[0].requests[id];
  r.status = 'resolved'; r.result = {text: '[TEST] Old.', released: true, announced: false, items: [{key: 'I1', uuid: 'Item.x', itemId: null, name: '[TEST] Rope', quantity: 1, include: true, given: false, error: ''}], gold: null, goldGiven: false, goldError: ''};
  t.settings.state = old;
  const once = readState(structuredClone(old)), twice = readState(structuredClone(once));
  assert.deepEqual(once, twice, 'reading again changes nothing');
  assert.equal(Object.values(once.periods)[0].requests[id].result.cost.state, 'legacy');
  assert.equal(migrateResults(once), 0, 'nothing left to migrate');
  assert.equal(Object.values(once.periods)[0].requests[id].result.text, '[TEST] Old.', 'the result itself is untouched');
  await t.gm.service.deliver();
  await t.gm.service.deliver();
  assert.equal(w.coins('A1').gp, 1000, 'never charged');
  assert.equal(t.p1.service.model().results[0].cost, null, 'nothing is said about a cost');
  assert.equal(stored(t, id).result.cost.state, 'legacy', 'saved with the next change');
  // A request approved before the update and released after it is charged as usual.
  const fresh = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(fresh.id, {gold: 3, pay_source: 'character'});
  await t.gm.service.resolve(fresh.id, {text: '[TEST] New.'});
  await t.gm.service.release();
  assert.equal(w.coins('A2').gp, 997);
  assert.equal(coinsText({gp: 997}), '997 gp');
});

test('F2: a player never receives another character\'s cost, nor the GM\'s cost preview or payer notes', async () => {
  const {t} = await costTable({wallets: {A1: {gp: 10}, A2: {gp: 5}}});
  const id = await scribed(t);
  await assert.rejects(t.p1.service.costPreview(), /Only the GM/);
  await assert.rejects(t.p1.service.payerNote(id), /Only the GM/);
  const before = t.p1.service.model().characters[0].requests[0];
  assert.equal(before.cost, null, 'nothing before release, not even the plan to charge');
  assert.equal(before.chargeCost, undefined);
  await t.gm.service.release();
  const p2m = t.p2.service.model();
  assert.doesNotMatch(JSON.stringify({...p2m, party: null}), /Mira|150 gp|10 gp/);
  assert.deepEqual(p2m.party.find(x => x.actorId === 'A1'), {actorId: 'A1', name: '[TEST] Mira', img: 'm.webp', status: 'Scribing', mine: false}, 'only the public word, never the cost');
});

// ---------- item 5: the Party Fund's one-step payment ----------
/** A purse with Party Fund's newer pay({amountCp, reason}): the whole amount and the change in one update. `answer` replaces its reply. */
function payPurse(start = {pp: 1, gp: 2, ep: 0, sp: 0, cp: 0}) {
  const coins = {...start}, pays = [], adjusts = [];
  const purse = {totals: () => ({...coins}), async adjust(a) { adjusts.push(a); }, answer: null,
    async pay({amountCp, reason}) {
      pays.push({amountCp, reason});
      if (purse.answer) return typeof purse.answer === 'function' ? purse.answer() : purse.answer;
      const before = {...coins}, plan = planCoinPayment(coins, amountCp);
      if (!plan.ok) return {ok: false, error: 'short', message: '[TEST] The purse is short.', before};
      Object.assign(coins, plan.after);
      return {ok: true, paid: plan.pay, change: plan.back, before, after: {...coins}};
    }};
  return {purse, coins, pays, adjusts};
}
const payTable = async p => {
  const gifts = createGifts({game: {actors: new Map(), modules: new Map([['ashen-gate-party-fund', {active: true, api: {purse: p.purse}}]])}});
  const t = makeTable({gifts});
  await t.gm.service.seedLibrary();
  await t.gm.service.createPeriod({type: 'extended', extendedDays: 7, activities: ['DT-ACT-WORKING'], participants: ['A1', 'A2']});
  await t.gm.service.presentPeriod();
  return t;
};
async function stashed(t, gold) {
  const r = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {gold, pay_source: 'party_stash'});
  await t.gm.service.resolve(r.id, {text: '[TEST] The party pays.'});
  return r.id;
}

test('item 5: with purse.pay the party stash pays in one step (whole amount, change made), never through adjust; never twice', async () => {
  const p = payPurse();
  const t = await payTable(p);
  const id = await stashed(t, 5);
  await t.gm.service.release();
  assert.deepEqual(p.pays, [{amountCp: 500, reason: 'Downtime: Working for [TEST] Bram'}]);
  assert.deepEqual(p.adjusts, [], 'the two adjust calls are not used');
  assert.deepEqual(p.coins, {pp: 0, gp: 7, ep: 0, sp: 0, cp: 0});
  assert.deepEqual([stored(t, id).result.cost.state, stored(t, id).result.cost.paid], ['taken', '1 pp']);
  assert.ok(t.gm.service.model().log.some(e => e.text === 'The party fund paid 5 gp for [TEST] Bram: Working.'));
  await t.gm.service.release(); await t.gm.service.deliver();
  assert.equal(p.pays.length, 1, 'never taken twice');
});

test('item 5: purse.pay short or refused: nothing is taken, the cost waits with the reason, and Settle outstanding… tries again once it can', async () => {
  const p = payPurse({pp: 0, gp: 2, ep: 0, sp: 0, cp: 0});
  const t = await payTable(p);
  const id = await stashed(t, 5);
  await t.gm.service.release();
  assert.deepEqual([stored(t, id).result.cost.state, stored(t, id).result.cost.error], ['due', 'The party fund has 2 gp of 5 gp.']);
  p.purse.answer = {ok: false, error: 'denied', message: '[TEST] Only the GM can pay from the purse.'};
  await t.gm.service.deliver();
  assert.equal(stored(t, id).result.cost.error, '[TEST] Only the GM can pay from the purse.');
  p.purse.answer = {ok: false, error: 'short'};
  await t.gm.service.deliver();
  assert.equal(stored(t, id).result.cost.error, 'The party fund has 2 gp of 5 gp.', 'no "before": the totals are read for the sentence');
  p.purse.answer = () => { throw new Error('[TEST] socket lost'); };
  await t.gm.service.deliver();
  assert.equal(stored(t, id).result.cost.error, '[TEST] socket lost');
  p.purse.answer = null; p.coins.gp = 9;
  await t.gm.service.deliver();
  assert.deepEqual([stored(t, id).result.cost.state, p.coins.gp], ['taken', 4]);
  assert.deepEqual(p.adjusts, []);
});

test('item 5: without purse.pay (an older Party Fund) the two adjust calls are used, as before', async () => {
  const {t, w} = await costTable({wallets: {A1: {gp: 0}, A2: {gp: 0}}});
  const id = await stashed(t, 5);
  await t.gm.service.release();
  assert.equal(w.adjusts.length, 2);
  assert.equal(stored(t, id).result.cost.state, 'taken');
});
