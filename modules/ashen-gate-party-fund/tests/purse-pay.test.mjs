// api.purse.pay: a whole amount from the party purse in one stash update and one fund-log entry (with Undo). The coin choice is the
// pure planPursePay (Merchants' shop order: gp first, smaller coins, then the smallest larger coin; change largest first, never ep).
// Mocked Foundry globals: proves the logic and the log rows, not the live Foundry UI.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID, planPursePay, payEntry, planPayUndo, payUndoable, payLine, payDetailText, cpPriceText, fundLogEntry} from '../scripts/core.mjs';
import {buildWorld, gm, alice} from './helpers/world.mjs';

const C = (o = {}) => ({cp: 0, sp: 0, ep: 0, gp: 0, pp: 0, ...o});

/* ---------- The pure planner ---------- */
test('exact amounts: gold first, then smaller coins; nothing back', () => {
  const p = planPursePay({coins: C({gp: 20, sp: 9, cp: 9}), amountCp: 1550});
  assert.equal(p.ok, true);
  assert.deepEqual(p.paid, C({gp: 15, sp: 5}));
  assert.deepEqual(p.change, C());
  assert.deepEqual(p.after, C({gp: 5, sp: 4, cp: 9}));
  assert.deepEqual(p.before, C({gp: 20, sp: 9, cp: 9}));
  // Not enough gold: the rest from silver and copper, still exact.
  assert.deepEqual(planPursePay({coins: C({gp: 1, sp: 3, cp: 7}), amountCp: 137}).paid, C({gp: 1, sp: 3, cp: 7}));
});
test('change: the smallest larger coin covers what is left, change comes back largest first, never electrum', () => {
  const p = planPursePay({coins: C({pp: 2}), amountCp: 150});
  assert.deepEqual(p.paid, C({pp: 1}));
  assert.deepEqual(p.change, C({gp: 8, sp: 5}));
  assert.deepEqual(p.after, C({pp: 1, gp: 8, sp: 5}));
  // Gold covers 3 of 3.5 gp; the 5 sp left is covered by one more gold piece (smallest larger coin), 5 sp back.
  const q = planPursePay({coins: C({gp: 10, pp: 3}), amountCp: 350});
  assert.deepEqual([q.paid, q.change], [C({gp: 4}), C({sp: 5})]);
  // Electrum on: change is never ep even when ep would fit.
  const r = planPursePay({coins: C({gp: 1}), amountCp: 50, electrum: true});
  assert.deepEqual([r.paid, r.change], [C({gp: 1}), C({sp: 5})]);
  // Net per coin: a coin never goes out and straight back.
  for (const plan of [p, q, r]) for (const c of Object.keys(plan.paid)) assert.ok(!(plan.paid[c] && plan.change[c]), c);
});
test('short: refused with the held amount; nothing is planned', () => {
  const p = planPursePay({coins: C({gp: 1, sp: 2}), amountCp: 200});
  assert.deepEqual([p.ok, p.error], [false, 'short']);
  assert.equal(p.message, 'The party purse holds 1 gp 2 sp, less than 2 gp.');
  assert.equal(p.paid, undefined);
});
test('electrum held while it is off is never spent and stays as it is; with it on, ep can pay', () => {
  const off = planPursePay({coins: C({ep: 10, gp: 1}), amountCp: 200, electrum: false});
  assert.deepEqual([off.ok, off.error], [false, 'short'], 'the 10 ep do not count while electrum is off');
  const ok = planPursePay({coins: C({ep: 3, gp: 2}), amountCp: 150, electrum: false});
  assert.deepEqual([ok.paid, ok.change, ok.after.ep], [C({gp: 2}), C({sp: 5}), 3]);
  const on = planPursePay({coins: C({ep: 3}), amountCp: 100, electrum: true});
  assert.deepEqual([on.paid, on.change, on.after], [C({ep: 2}), C(), C({ep: 1})]);
});
test('zero and bad amounts are refused as bad; missing currency is no-stash', () => {
  for (const amountCp of [0, -5, 1.5, '100', null, undefined, NaN, Number.MAX_SAFE_INTEGER + 1]) {
    const p = planPursePay({coins: C({gp: 5}), amountCp});
    assert.deepEqual([p.ok, p.error], [false, 'bad'], String(amountCp));
  }
  assert.equal(planPursePay({coins: null, amountCp: 1}).error, 'no-stash');
  assert.equal(planPursePay({coins: C({gp: 1}), amountCp: 1, priceCoin: 'zz'}).error, 'bad');
});
test('the value always adds up: before minus after is the amount, nothing below 0', () => {
  const holds = [C({cp: 3, sp: 1, gp: 2, pp: 1}), C({pp: 5}), C({cp: 999}), C({sp: 7, ep: 4, gp: 1}), C({gp: 3, sp: 'x', cp: -4})];
  const v = c => c.cp + 10 * c.sp + 50 * c.ep + 100 * c.gp + 1000 * c.pp;
  for (const coins of holds) for (const electrum of [false, true]) for (let amountCp = 1; amountCp <= 1600; amountCp += 37) {
    const p = planPursePay({coins, amountCp, electrum});
    if (!p.ok) { assert.equal(p.error, 'short'); continue; }
    assert.equal(v(p.before) - v(p.after), amountCp);
    assert.equal(v(p.paid) - v(p.change), amountCp);
    assert.ok(Object.values(p.after).every(n => n >= 0));
    assert.equal(p.change.ep, 0);
  }
});
test('the log entry, its line and the undo plan', () => {
  const plan = planPursePay({coins: C({pp: 2}), amountCp: 150});
  const e = payEntry({id: 'pay1', plan, user: gm, reason: '  [TEST] Training costs  ', source: 'Downtime', realTime: 10});
  assert.deepEqual([e.kind, e.approval, e.moved, e.amountCp, e.reason, e.source, e.undone], ['purse-pay', 'gm', true, 150, '[TEST] Training costs', 'Downtime', false]);
  assert.equal(fundLogEntry(e), true);
  assert.equal(payLine(e), 'GM paid 1 gp 5 sp from the party purse (Downtime)');
  assert.equal(payDetailText(e), 'Paid 1 pp · change 8 gp 5 sp');
  assert.equal(cpPriceText(0), '0 cp');
  assert.equal(payUndoable(e), true);
  assert.deepEqual(planPayUndo(e, C({pp: 1, gp: 8, sp: 5})), {ok: true, reason: '', next: {sp: 0, gp: 0, pp: 2}});
  const spent = planPayUndo(e, C({pp: 1, gp: 2, sp: 5}));
  assert.equal(spent.ok, false); assert.match(spent.reason, /has 2 gp, fewer than the 8 gp change/);
  assert.equal(planPayUndo(e, undefined).ok, false);
  assert.throws(() => planPayUndo({...e, undone: true}, C()), /already undone/);
});

/* ---------- Through the api ---------- */
const w = buildWorld();
await import('../scripts/main.mjs');
const api = w.boot();
const purse = () => ({...w.stash.system.currency});
const setPurse = c => { w.stash.system.currency = C(c); };
const log = () => game.settings.get(ID, 'fundLog');

test('pay is on the purse api under the same contract', () => {
  assert.equal(api.purse.contract, 'ag-party-fund-purse/1');
  assert.equal(typeof api.purse.pay, 'function');
});
test('GM: one stash update, one fund-log entry, the documented return shape', async () => {
  setPurse({pp: 2, gp: 1}); w.updates.length = 0; await game.settings.set(ID, 'fundLog', []);
  const r = await api.purse.pay({amountCp: 250, reason: '[TEST] Healer', source: 'Downtime'});
  assert.equal(r.ok, true);
  // 1 gp, then 1 pp covers the 1.5 gp left; 8 gp 5 sp back. Net per coin: the gold piece comes straight back, so it is not "paid".
  assert.deepEqual([r.paid, r.change], [C({pp: 1}), C({gp: 7, sp: 5})]);
  assert.deepEqual([r.before, r.after], [C({pp: 2, gp: 1}), C({pp: 1, gp: 8, sp: 5})]);
  assert.equal(typeof r.entryId, 'string');
  assert.deepEqual(w.updates, [{id: 'stash', d: {'system.currency.sp': 5, 'system.currency.gp': 8, 'system.currency.pp': 1}}], 'one update, only the coins that change');
  assert.deepEqual(purse(), C({pp: 1, gp: 8, sp: 5}));
  assert.equal(log().length, 1);
  const e = log()[0];
  assert.deepEqual([e.id, e.kind, e.amountCp, e.reason, e.source, e.userName], [r.entryId, 'purse-pay', 250, '[TEST] Healer', 'Downtime', 'GM']);
});
test('a signature without source works (Downtime calls pay({amountCp, reason}))', async () => {
  setPurse({gp: 3});
  const r = await api.purse.pay({amountCp: 100, reason: '[TEST] Lodging'});
  assert.deepEqual([r.ok, r.paid.gp, log().at(-1).source], [true, 1, '']);
});
test('refusals never throw and change nothing: short, bad, zero, no stash, a player', async () => {
  setPurse({gp: 1}); w.updates.length = 0; const n = log().length;
  const short = await api.purse.pay({amountCp: 500, reason: 'x'});
  assert.deepEqual([short.ok, short.error], [false, 'short']); assert.match(short.message, /holds 1 gp, less than 5 gp/);
  for (const bad of [{amountCp: 0}, {amountCp: 1.5}, {amountCp: '100'}, {}, {amountCp: 10, reason: 7}]) {
    const r = await api.purse.pay(bad);
    assert.deepEqual([r.ok, r.error], [false, 'bad'], JSON.stringify(bad)); assert.equal(typeof r.message, 'string');
  }
  assert.deepEqual((await api.purse.pay()).error, 'bad');
  const denied = await w.as(alice, () => api.purse.pay({amountCp: 10, reason: 'x'}));
  assert.deepEqual([denied.ok, denied.error], [false, 'denied']);
  const flags = w.stash.flags; w.stash.flags = {};
  const none = await api.purse.pay({amountCp: 10});
  w.stash.flags = flags;
  assert.deepEqual([none.ok, none.error], [false, 'no-stash']);
  assert.deepEqual([w.updates.length, log().length, purse()], [0, n, C({gp: 1})]);
});
test('two payments at once never read the same total', async () => {
  setPurse({gp: 3});
  const [a, b, c] = await Promise.all([api.purse.pay({amountCp: 100}), api.purse.pay({amountCp: 100}), api.purse.pay({amountCp: 200})]);
  assert.deepEqual([a.ok, b.ok, c.ok, c.error], [true, true, false, 'short']);
  assert.equal(purse().gp, 1);
});
test('electrum off: ep held is left alone; the GM switch is read at call time', async () => {
  setPurse({ep: 4, gp: 1});
  const r = await api.purse.pay({amountCp: 100});
  assert.deepEqual([r.ok, purse().ep, purse().gp], [true, 4, 0]);
  assert.equal((await api.purse.pay({amountCp: 100})).error, 'short');
});
test('Undo through purse.undo: paid coins back, change out, one update; refused (and logged) once the change is spent', async () => {
  setPurse({pp: 1}); await game.settings.set(ID, 'fundLog', []);
  const r = await api.purse.pay({amountCp: 150, reason: '[TEST] Rope'});
  assert.deepEqual(purse(), C({gp: 8, sp: 5}));
  // The change is spent: refused, nothing changes, the refusal is on the entry.
  w.stash.system.currency.gp = 2; w.updates.length = 0;
  const no = await api.purse.undo(r.entryId);
  assert.equal(no.ok, false); assert.match(no.reason, /has 2 gp, fewer than the 8 gp change/);
  assert.deepEqual([w.updates.length, log()[0].undone, log()[0].undo.length], [0, false, 1]);
  w.stash.system.currency.gp = 8;
  const yes = await api.purse.undo(r.entryId);
  assert.equal(yes.ok, true);
  assert.deepEqual(purse(), C({pp: 1}));
  assert.equal(w.updates.length, 1, 'one update');
  assert.equal(log()[0].undone, true);
  await assert.rejects(() => api.purse.undo(r.entryId), /already undone/);
  await assert.rejects(() => w.as(alice, () => api.purse.undo(r.entryId)), /GM only/);
});
test('History: the GM sees the row with Undo; a player sees it without undo attempts', async () => {
  setPurse({gp: 5}); await game.settings.set(ID, 'fundLog', []);
  await api.purse.pay({amountCp: 120, reason: '[TEST] Fee', source: 'Downtime'});
  const {logRow} = await import('../scripts/fund.mjs');
  const html = logRow(log()[0]);
  assert.match(html, /GM paid 1 gp 2 sp from the party purse \(Downtime\)/);
  assert.match(html, /Paid 2 gp · change 8 sp/);
  assert.match(html, /data-action="purse-undo"/);
  assert.match(html, /Purse · GM/);
  await game.settings.set(ID, 'playerAccessEnabled', true); await game.settings.set(ID, 'fundEnabled', true);
  const seen = await w.as(alice, () => api.purse.log());
  assert.deepEqual([seen[0].kind, seen[0].undo], ['purse-pay', []]);
  assert.equal((await w.as(alice, async () => logRow(seen[0]))).includes('purse-undo'), false, 'no Undo for a player');
});
