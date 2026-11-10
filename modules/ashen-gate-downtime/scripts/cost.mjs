/**
 * The cost of an activity: taken once, at release, from whoever pays (Robb, Q1). Pure: no Foundry globals.
 *
 * Stored on a released request's result (written by ops.releaseResults, updated by ops.markDelivered):
 *   result.cost = {state, amount (gp), from: 'character' | 'party_stash' | 'gm', paid (coins text), error, at}
 *   state: 'due' (not taken yet: the payer could not pay, or no try yet), 'taken', 'waived' (the GM unticked Charge the cost, or let it
 *   go after release), 'gm' (who pays is "the GM decides": nothing is taken), 'none' (no gold cost), 'legacy' (released before costs were
 *   charged: never charged). result.chargeCost (false = the GM unticked "Charge the cost" in Write result…) is read at release.
 * A released result without `cost` was released before this existed: it reads as 'legacy' (see ops.readState), so nothing is ever charged
 * for it, however often Settle outstanding… runs.
 */
export const COINS = Object.freeze(['cp', 'sp', 'ep', 'gp', 'pp']);
export const CP_VALUE = Object.freeze({cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000});
/** Coins given back as change: never electrum. */
export const CHANGE_COINS = Object.freeze(['pp', 'gp', 'sp', 'cp']);
export const COST_STATES = Object.freeze(['due', 'taken', 'waived', 'gm', 'none', 'legacy']);

const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const byValueDesc = list => [...list].sort((a, b) => CP_VALUE[b] - CP_VALUE[a]);
/** Whole coins >= 0 for each coin (anything else reads as 0). */
export const coinSet = (coins, list = COINS) => Object.fromEntries(list.map(c => { const n = Math.floor(Number(coins?.[c])); return [c, Number.isFinite(n) && n > 0 ? n : 0]; }));
export const valueCp = coins => COINS.reduce((n, c) => n + (Number(coins?.[c]) || 0) * CP_VALUE[c], 0);
/** "1 pp 5 gp", largest coin first; "nothing" for none. */
export const coinsText = coins => byValueDesc(COINS).filter(c => Number(coins?.[c]) > 0).map(c => `${coins[c]} ${c}`).join(' ') || 'nothing';
/** An amount in copper as coins for reading: "150 gp", "12 gp 5 sp". */
export function cpText(cp) {
  let rest = Math.max(0, Math.round(Number(cp) || 0));
  const out = {};
  for (const c of ['gp', 'sp', 'cp']) { out[c] = Math.floor(rest / CP_VALUE[c]); rest -= out[c] * CP_VALUE[c]; }
  return coinsText(out) === 'nothing' ? '0 gp' : coinsText(out);
}
export const gpToCp = gp => Math.round(Number(gp) * 100);

/**
 * How `hold` pays `amountCp`: gold first, then smaller coins, then the smallest larger coin that covers what is left; change comes back
 * largest coin first (never electrum). The same order as Ashen Gate | Merchants pays a shop, with unlimited change. Never below 0.
 * Returns {ok: true, pay, back, after, paid: text} or {ok: false, heldCp, error: 'short' | 'bad'}.
 */
export function planCoinPayment(hold, amountCp) {
  if (!plain(hold)) return {ok: false, heldCp: 0, error: 'bad'};
  if (!Number.isSafeInteger(amountCp) || amountCp < 0) return {ok: false, heldCp: valueCp(coinSet(hold)), error: 'bad'};
  const have = coinSet(hold), heldCp = valueCp(have);
  if (heldCp < amountCp) return {ok: false, heldCp, error: 'short'};
  const given = Object.fromEntries(COINS.map(c => [c, 0]));
  let rem = amountCp;
  for (const c of byValueDesc(COINS.filter(c => CP_VALUE[c] <= CP_VALUE.gp))) {
    const n = Math.min(have[c], Math.floor(rem / CP_VALUE[c])); given[c] += n; rem -= n * CP_VALUE[c];
  }
  while (rem > 0) {
    const left = COINS.filter(c => have[c] > given[c]), cover = left.filter(c => CP_VALUE[c] >= rem);
    if (cover.length) { const c = cover.sort((a, b) => CP_VALUE[a] - CP_VALUE[b])[0]; given[c] += 1; rem -= CP_VALUE[c]; continue; }
    const c = byValueDesc(left)[0], n = Math.min(have[c] - given[c], Math.floor(rem / CP_VALUE[c]));
    given[c] += n; rem -= n * CP_VALUE[c];
  }
  let change = -rem;
  const backRaw = Object.fromEntries(COINS.map(c => [c, 0]));
  for (const c of CHANGE_COINS) { backRaw[c] = Math.floor(change / CP_VALUE[c]); change -= backRaw[c] * CP_VALUE[c]; }
  const net = Object.fromEntries(COINS.map(c => [c, backRaw[c] - given[c]]));
  const pay = Object.fromEntries(COINS.map(c => [c, Math.max(0, -net[c])])), back = Object.fromEntries(COINS.map(c => [c, Math.max(0, net[c])]));
  return {ok: true, pay, back, after: Object.fromEntries(COINS.map(c => [c, have[c] + net[c]])), paid: coinsText(pay), change: coinsText(back)};
}

/** The cost record written when a result is released. r: the stored request. */
export function costAtRelease(r) {
  const amount = typeof r.gold === 'number' && Number.isFinite(r.gold) && r.gold > 0 ? r.gold : 0;
  const from = ['character', 'party_stash', 'gm'].includes(r.pay_source) ? r.pay_source : 'gm';
  const base = {amount, from, paid: '', error: '', at: null};
  if (!amount) return {...base, state: 'none'};
  if (from === 'gm') return {...base, state: 'gm'};
  if (r.result?.chargeCost === false) return {...base, state: 'waived'};
  return {...base, state: 'due'};
}

/** A stored cost record with defaults, or null when there is none. Never throws. */
export function costRecord(result) {
  const c = result?.cost;
  if (!plain(c) || !COST_STATES.includes(c.state)) return null;
  return {state: c.state, amount: typeof c.amount === 'number' && c.amount >= 0 ? c.amount : 0, from: ['character', 'party_stash', 'gm'].includes(c.from) ? c.from : 'gm',
    paid: typeof c.paid === 'string' ? c.paid : '', error: typeof c.error === 'string' ? c.error : '', at: Number.isFinite(c.at) ? c.at : null};
}

/** True while the cost of a released result still has to be taken. */
export const costDue = r => r?.status === 'resolved' && r.result?.released === true && costRecord(r.result)?.state === 'due';

/** Who pays, in words: "[TEST] Mira", "the party fund". */
export const payerText = (from, actorName) => (from === 'party_stash' ? 'the party fund' : actorName || 'the character');

/**
 * The cost as the viewer may read it. Before release only the GM sees what will happen; once released the player sees what was taken
 * from them (or why it was not). Returns {state, text, due} or null when there is nothing to say.
 */
export function costView(r, {gm, actorName}) {
  const released = r.status === 'resolved' && r.result?.released === true;
  const amount = typeof r.gold === 'number' && r.gold > 0 ? r.gold : 0;
  if (!released) {
    if (!gm || !amount) return null;
    if (r.pay_source === 'gm') return {state: 'gm', due: false, text: `${amount} gp: not charged (the GM decides who pays)`};
    const who = payerText(r.pay_source, actorName);
    return r.result?.chargeCost === false ? {state: 'waived', due: false, text: `${amount} gp from ${who}: not charged`} : {state: 'pending', due: false, text: `${amount} gp from ${who}: taken when released`};
  }
  const c = costRecord(r.result);
  if (!c || c.state === 'none' || c.state === 'legacy') return null;
  const who = payerText(c.from, actorName);
  if (c.state === 'taken') return {state: c.state, due: false, text: `Cost: ${c.amount} gp paid by ${who}${c.paid && c.paid !== `${c.amount} gp` ? ` (${c.paid})` : ''}`};
  if (c.state === 'gm') return {state: c.state, due: false, text: `Cost: ${c.amount} gp, not charged`};
  if (c.state === 'waived') return {state: c.state, due: false, text: `Cost: ${c.amount} gp, not charged`};
  return {state: 'due', due: true, text: `Cost: ${c.amount} gp from ${who}, not taken${c.error ? `: ${c.error.replace(/\.$/, '')}` : ' yet'}`};
}
