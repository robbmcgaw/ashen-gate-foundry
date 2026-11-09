/**
 * Party Fund: pure rules for the party stash (moved here from Ashen Gate | Utilities 0.50.x): item rows, the stash history,
 * containers, Delete, and GM gold awards with Undo. No Foundry globals.
 *
 * The stash history is its own list (setting `stashHistory`): item moves (deposit, withdraw, delete) and gold awards. Coin moves
 * of the purse are in the fund log (core.mjs); the History tab shows both.
 */
import {COINS, COIN_LABELS, GOLD_MAX, HISTORY_APPROVALS, ELECTRUM_OFF, escapeHTML} from './core.mjs';

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
const coinWord = coin => (coin === 'gp' ? 'gold' : String(COIN_LABELS[coin] ?? coin).toLowerCase());
/** Coin of a history entry; gold awards from before 0.10.0 have none and were gp. */
export const entryCoin = entry => (COINS.includes(entry?.coin) ? entry.coin : 'gp');
/** The kinds the stash history holds. Everything else a copied Utilities history held belongs to the purse (fund log). */
export const STASH_KINDS = Object.freeze(['deposit', 'withdraw', 'delete', 'gold-award']);
export const isStashEntry = h => Boolean(h) && typeof h === 'object' && typeof h.id === 'string' && STASH_KINDS.includes(h.kind);

/** Display row for one stash Item. Weight and value are per item, as dnd5e stores them. */
export function stashRow(item, {typeLabel = t => t, electrum = true} = {}) {
  const sys = item?.system ?? {};
  const w = sys.weight !== null && typeof sys.weight === 'object' ? sys.weight : {value: sys.weight, units: ''};
  const weight = num(w.value), price = sys.price !== null && typeof sys.price === 'object' ? sys.price : {value: sys.price, denomination: 'gp'};
  const value = num(price.value);
  return {id: item?.id, uuid: item?.uuid ?? null, img: typeof item?.img === 'string' ? item.img : null, name: String(item?.name ?? 'Unnamed Item'),
    quantity: num(sys.quantity) ?? 1, weight: weight ? `${weight} ${w.units || 'lb'}` : '—', value: value ? priceText(value, price.denomination || 'gp', electrum) : '—',
    type: item?.type ?? 'item', typeLabel: typeLabel(item?.type ?? 'item')};
}
/** 0.13.2: an ep price is shown in gp, sp or cp (same value) while electrum is off; the item itself is not changed. */
export function priceText(value, denomination = 'gp', electrum = true) {
  if (denomination !== 'ep' || electrum) return `${value} ${denomination}`;
  const cp = Math.round(value * 50 * 1e6) / 1e6;
  return cp % 100 === 0 ? `${cp / 100} gp` : cp % 10 === 0 ? `${cp / 10} sp` : `${cp} cp`;
}

/* ---- v0.6.0: stash history log ---- */
export const STASH_HISTORY_CAP = 500;
/** One history record. `moved` is false for a denied or timed-out take-out (the item stayed). */
export function historyEntry({id, kind, approval, user, actor, item, worldTime = null, realTime = Date.now()} = {}) {
  if (!['deposit', 'withdraw', 'delete'].includes(kind)) throw new TypeError('History kind must be deposit or withdraw (or delete).');
  if (!HISTORY_APPROVALS.includes(approval)) throw new TypeError('Unknown history approval.');
  const row = item ?? {};
  return {id: String(id ?? `h${realTime}`), kind, approval, moved: approval !== 'denied' && approval !== 'timed-out',
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', actorId: str(actor?.id), actorName: str(actor?.name),
    itemName: str(row.name) ?? 'Unnamed Item', itemUuid: str(row.uuid, 400), img: str(row.img, 400), quantity: num(row.quantity) ?? 1,
    ...(num(row.contents) > 0 ? {contents: num(row.contents)} : {}),
    ...(kind === 'delete' && num(row.left) > 0 ? {left: num(row.left)} : {}),
    worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** 0.13.1: " (with 3 items inside)" for a container entry; '' for anything else, including entries from before 0.13.1. */
export const contentsNote = n => (num(n) > 0 ? ` (with ${n} ${n === 1 ? 'item' : 'items'} inside)` : '');
/* ---- 0.13.1: a container moves with everything inside it ---- */
/**
 * The item followed by everything inside it, nested containers included, parents before children. dnd5e keeps a
 * container's contents as separate Items on the same Actor (or in the world) whose `system.container` is the
 * container's id; `items` is that collection. A cycle or a repeated id is visited once.
 */
export function containedItems(item, items) {
  const all = [...(items ?? [])], out = [item], seen = new Set([item?.id]);
  for (let i = 0; i < out.length; i++) {
    for (const c of all) if (c?.system?.container === out[i].id && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
  }
  return out;
}
/**
 * Creation data for moving `item` and its contents: every copy gets a fresh `_id` (create with `keepId`) and each
 * `system.container` points at the new id of its copied container. The moved item itself leaves any container it was
 * in on the source. Everything else in the data is kept as is. `strip` lists top-level keys to drop (e.g. `folder`).
 */
export function moveBundle(item, items, {randomId, strip = []} = {}) {
  if (typeof randomId !== 'function') throw new TypeError('moveBundle needs randomId.');
  const docs = containedItems(item, items), ids = new Map(docs.map(d => [d.id, randomId()]));
  const data = docs.map((d, i) => {
    const o = d.toObject();
    for (const k of strip) delete o[k];
    o._id = ids.get(d.id);
    if (i > 0) o.system = {...(o.system ?? {}), container: ids.get(d.system.container)};
    else if (o.system?.container) o.system = {...o.system, container: null};
    return o;
  });
  return {sourceIds: docs.map(d => d.id), data, contents: docs.length - 1};
}
/**
 * 0.29.0: what a stash Delete removes. `requested` is a whole number of the stack, or undefined / 'all' for everything.
 * A container (one that holds items) is deleted whole, with what it holds; a stack of ordinary items can lose part.
 * Returns {ok, remove, whole, left} or {ok: false, reason}.
 */
export function planStashDelete({quantity, requested, contents = 0, name = 'that item'} = {}) {
  const have = num(quantity) ?? 1;
  if (requested === undefined || requested === null || requested === '' || requested === 'all') return {ok: true, remove: have, whole: true, left: 0};
  const n = Number(requested);
  if (!Number.isInteger(n) || n < 1) return {ok: false, reason: 'Enter a whole number of 1 or more.'};
  if (n > have) return {ok: false, reason: `The stash holds only ${have} of ${name}.`};
  if (n === have) return {ok: true, remove: have, whole: true, left: 0};
  if (contents > 0) return {ok: false, reason: `${name} holds other items, so it can only be deleted whole.`};
  return {ok: true, remove: n, whole: false, left: have - n};
}
/** Newest last; the oldest entries are trimmed once the cap is passed. Never mutates the input. */
export function appendHistory(list, entry, cap = STASH_HISTORY_CAP) {
  const next = [...(Array.isArray(list) ? list : []), entry];
  return next.length > cap ? next.slice(next.length - cap) : next;
}

/* ---- v0.8.0: GM gold awards (dnd5e system.currency), logged in stash history with Undo ---- */
/**
 * What each recipient gets. mode 'each': everyone gets `amount`. mode 'split': `amount` is shared evenly in
 * whole gp; the remainder is not paid to anyone (it stays with the GM) and is returned so it can be shown.
 * recipients: [{id, name, held}] with `held` (or the 0.8 name `gp`) read fresh from the actor for the chosen coin.
 * v0.10.0: `coin` picks the dnd5e denomination (cp/sp/ep/gp/pp, default gp); nothing is converted.
 * v0.13.2: `electrum: false` (GM Setup "Use electrum" off) refuses ep.
 */
export function planGoldAward({amount, mode = 'each', recipients, coin = 'gp', electrum = true} = {}) {
  const amt = Number(amount);
  if (!COINS.includes(coin)) throw Error(`Coin must be one of ${COINS.join(', ')}.`);
  if (coin === 'ep' && !electrum) throw Error(ELECTRUM_OFF);
  if (!Number.isInteger(amt) || amt < 1 || amt > GOLD_MAX) throw Error(`${coin === 'gp' ? 'Gold' : COIN_LABELS[coin]} must be a whole number from 1 to ${GOLD_MAX}.`);
  if (!['each', 'split'].includes(mode)) throw Error('Mode must be "each" or "split".');
  const list = [...new Map((recipients ?? []).filter(r => r?.id).map(r => [r.id, {...r, held: r.held ?? r.gp}])).values()];
  if (!list.length) throw Error('Choose at least one character.');
  for (const r of list) if (!Number.isFinite(r.held)) throw Error(`${r.name ?? r.id} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`);
  const share = mode === 'each' ? amt : Math.floor(amt / list.length);
  if (share < 1) throw Error(`${amt} ${coin} cannot be split between ${list.length} characters in whole ${coin}.`);
  const remainder = mode === 'each' ? 0 : amt - share * list.length;
  return {amount: amt, mode, coin, share, remainder, total: share * list.length,
    recipients: list.map(r => ({actorId: r.id, actorName: String(r.name ?? ''), before: r.held, added: share, after: r.held + share}))};
}
/** History record of a gold award. Lives in the stash history list next to deposits/withdrawals. */
export function goldAwardEntry({id, plan, reason = '', isPublic = false, user, worldTime = null, realTime = Date.now()} = {}) {
  if (!plan?.recipients?.length) throw new TypeError('A gold award needs recipients.');
  return {id: String(id ?? `g${realTime}`), kind: 'gold-award', approval: 'gm', moved: true,
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', amount: plan.amount, mode: plan.mode, coin: COINS.includes(plan.coin) ? plan.coin : 'gp', share: plan.share, remainder: plan.remainder,
    reason: String(reason ?? '').trim().slice(0, 240), public: Boolean(isPublic),
    recipients: plan.recipients.map(r => ({actorId: r.actorId, actorName: str(r.actorName) ?? '', before: r.before, added: r.added, after: r.after, undone: false})),
    undo: [], worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/**
 * Undo decision per recipient. Only recipients not already undone are considered; each is reversed only if
 * the character still holds at least the coins that were added. `gpOf(actorId, coin)` returns the current amount
 * of the award's coin (gp for entries from before 0.10.0) or null when missing.
 */
export function planGoldUndo(entry, gpOf) {
  if (entry?.kind !== 'gold-award') throw Error('That history entry is not a gold award.');
  const open = (entry.recipients ?? []).filter(r => !r.undone), coin = entryCoin(entry);
  if (!open.length) throw Error(`This ${coin === 'gp' ? 'gold' : 'coin'} award was already undone.`);
  return open.map(r => {
    const gp = gpOf(r.actorId, coin);
    if (gp === undefined) return {...r, ok: false, reason: `${r.actorName} no longer exists.`};
    if (gp === null) return {...r, ok: false, reason: `${r.actorName} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`};
    if (gp < r.added) return {...r, ok: false, reason: `${r.actorName} has ${gp} ${coin}, fewer than the ${r.added} ${coin} awarded.`};
    return {...r, ok: true, reason: '', now: gp, next: gp - r.added};
  });
}
/** New entry with the reversed recipients marked; never mutates the input. */
export function applyGoldUndo(entry, results, {user, realTime = Date.now()} = {}) {
  const done = new Set(results.filter(r => r.ok).map(r => r.actorId));
  return {...entry, recipients: entry.recipients.map(r => done.has(r.actorId) ? {...r, undone: true} : r),
    undo: [...(entry.undo ?? []), {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime,
      results: results.map(r => ({actorId: r.actorId, actorName: r.actorName, ok: r.ok, reason: r.reason, removed: r.ok ? r.added : 0}))}]};
}
/** Short chat card for an award (GM whisper, or public if the GM ticked it). */
export function goldCardHTML(entry) {
  const E = escapeHTML, c = entryCoin(entry), how = entry.mode === 'split' ? `${E(entry.amount)} ${c} split evenly` : `${E(entry.share)} ${c} each`;
  const rows = entry.recipients.map(r => `<li><strong>${E(r.actorName)}</strong>: +${E(r.added)} ${c}</li>`).join('');
  return `<div class="ag-party-fund-gold"><h3>${c === 'gp' ? 'Gold' : 'Coins'} awarded: ${how}</h3>${entry.reason ? `<p>${E(entry.reason)}</p>` : ''}<ul>${rows}</ul>${entry.remainder ? `<p>${E(entry.remainder)} ${c} left over was not handed out.</p>` : ''}</div>`;
}
