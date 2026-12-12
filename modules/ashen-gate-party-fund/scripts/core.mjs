/** Ashen Gate | Party Fund: pure rules for the party purse, coin moves, electrum and coin exchange. No Foundry globals. */
export const ID = 'ashen-gate-party-fund';
export const VERSION = '0.4.2';
/** The namespace the purse and stash settings, logs and the stash marker lived under before they moved here (Ashen Gate | Utilities up to 0.50.x). Read only. */
export const LEGACY_ID = 'ashen-gate-utilities';
/** The name a new stash character gets (the GM may rename it: the stash is found by its marker flag, not its name). */
export const DEFAULT_STASH_NAME = 'Party';
export const LEVEL_BACKUP_REFUSAL = 'That is a level backup copy, not a playable character.';
export const escapeHTML = x => String(x ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
/** A level backup copy of a character (Character Hub) is never a buyer, seller or payer. */
export const isLevelBackup = actor => Boolean(actor?.flags?.['ashen-gate-character-hub']?.levelBackup);
/** Largest whole amount of one coin a single change may name. */
export const GOLD_MAX = 1000000;
/** How a purse move or purchase was approved. `gm` = the GM did it; `not-required` = no vote was needed. */
export const HISTORY_APPROVALS = ['accepted', 'denied', 'timed-out', 'not-required', 'gm'];
/** The fund log (purse moves, coin exchanges, shop purchases and sales) keeps this many entries, newest last. */
export const FUND_LOG_CAP = 500;
/** `list` with `entry` added at the end, capped at `cap` entries. Never mutates `list`. */
export const appendFundLog = (list, entry, cap = FUND_LOG_CAP) => [...(Array.isArray(list) ? list : []), entry].slice(-cap);
/** The short name of how a purse move or purchase was approved. */
export function approvalLabel(entry) {
  return {accepted: 'Party accepted', denied: 'Party denied', 'timed-out': 'No answer in time', 'not-required': 'No vote needed', gm: 'GM'}[entry?.approval] ?? '';
}
/* ---- the take-out consent poll (shared pattern with the stash vote) ---- */
export const CONSENT_TIMEOUT_MS = 60000;
/** Who must approve a take-out: every other active, non-GM user. */
export const consentVoters = (users, requesterId) => [...(users ?? [])].filter(u => u?.active && !u.isGM && u.id !== requesterId).map(u => u.id);
export function createPoll({id, requesterId, voters, now = Date.now(), timeoutMs = CONSENT_TIMEOUT_MS}) {
  if (!id || !requesterId) throw Error('Missing request identity.');
  return {id: String(id), requesterId, voters: [...new Set(voters ?? [])].filter(v => v !== requesterId), votes: {}, expiresAt: now + timeoutMs};
}
/** Records one voter's answer. A deny is final; only listed voters may vote. */
export function recordVote(poll, {userId, vote}) {
  if (!poll.voters.includes(userId)) throw Error('You were not asked to approve this request.');
  if (!['accept', 'deny'].includes(vote)) throw Error('Vote must be accept or deny.');
  if (poll.votes[userId] !== 'deny') poll.votes[userId] = vote;
  return poll;
}
/** 'denied' as soon as anyone denies, 'approved' when every voter accepted (or there are none), 'expired' at the deadline. */
export function pollOutcome(poll, now = Date.now()) {
  const votes = poll.voters.map(id => poll.votes[id]);
  if (votes.includes('deny')) return 'denied';
  if (votes.every(v => v === 'accept')) return 'approved';
  return now >= poll.expiresAt ? 'expired' : 'pending';
}

/* ---- v0.10.0: party purse (dnd5e system.currency on the stash Actor), coin moves, GM adjust, Undo ---- */
/** dnd5e currency keys, lowest to highest. Shown as five separate counters; nothing is ever converted. */
export const COINS = Object.freeze(['cp', 'sp', 'ep', 'gp', 'pp']);
export const COIN_LABELS = Object.freeze({cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum'});
const coinWord = coin => (coin === 'gp' ? 'gold' : String(COIN_LABELS[coin] ?? coin).toLowerCase());
/** Coin of a history entry; gold awards from before 0.10.0 have none and were gp. */
/** One coin as dnd5e stores it (blank counts as 0), or null when the dnd5e currency path is missing. */
export function readCoin(actor, coin) {
  if (!COINS.includes(coin)) return null;
  const cur = actor?.system?.currency;
  if (!cur || typeof cur !== 'object') return null;
  const v = cur[coin];
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
/** All five coins, or null when the actor has no dnd5e currency. */
export function readCoins(actor) {
  if (!actor?.system?.currency || typeof actor.system.currency !== 'object') return null;
  return Object.fromEntries(COINS.map(c => [c, readCoin(actor, c) ?? 0]));
}
const wholeAmount = (amount, {min = 1} = {}) => {
  const n = Number(amount);
  if (amount === '' || amount === null || !Number.isInteger(n) || n < min || n > GOLD_MAX) throw Error(`Amount must be a whole number from ${min} to ${GOLD_MAX}.`);
  return n;
};
const checkCoin = (coin, electrum = true) => { if (!COINS.includes(coin)) throw Error(`Coin must be one of ${COINS.join(', ')}.`); if (coin === 'ep' && !electrum) throw Error(ELECTRUM_OFF); return coin; };
/**
 * A character ↔ purse move. 'deposit' takes coins from the character into the purse; 'take' the reverse.
 * Never more than the giver holds, so neither side can go negative. `actorHas`/`purseHas` are the current amounts.
 */
export function planCoinMove({kind, coin, amount, actorHas, purseHas, actorName = 'The character', electrum = true} = {}) {
  if (!['deposit', 'take'].includes(kind)) throw Error('Move must be deposit or take.');
  checkCoin(coin, electrum);const amt = wholeAmount(amount);
  if (!Number.isFinite(actorHas)) throw Error(`${actorName} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`);
  if (!Number.isFinite(purseHas)) throw Error(`The party purse has no dnd5e currency (system.currency.${coin}).`);
  if (kind === 'deposit' && actorHas < amt) throw Error(`${actorName} has ${actorHas} ${coin}, fewer than ${amt} ${coin}.`);
  if (kind === 'take' && purseHas < amt) throw Error(`The party purse has ${purseHas} ${coin}, fewer than ${amt} ${coin}.`);
  const sign = kind === 'deposit' ? 1 : -1;
  return {kind, coin, amount: amt, actorBefore: actorHas, actorAfter: actorHas - sign * amt, purseBefore: purseHas, purseAfter: purseHas + sign * amt};
}
/** GM purse change: 'add', 'remove' (never below 0) or 'set' (0 allowed). */
export function planPurseAdjust({op, coin, amount, purseHas, electrum = true} = {}) {
  if (!['add', 'remove', 'set'].includes(op)) throw Error('Adjust must be add, remove or set.');
  checkCoin(coin, electrum);const amt = wholeAmount(amount, {min: op === 'set' ? 0 : 1});
  if (!Number.isFinite(purseHas)) throw Error(`The party purse has no dnd5e currency (system.currency.${coin}).`);
  if (op === 'remove' && purseHas < amt) throw Error(`The party purse has ${purseHas} ${coin}, fewer than ${amt} ${coin}.`);
  const after = op === 'add' ? purseHas + amt : op === 'remove' ? purseHas - amt : amt;
  if (after === purseHas) throw Error(`The party purse already has ${purseHas} ${coin}.`);
  return {op, coin, amount: amt, purseBefore: purseHas, purseAfter: after};
}
export const PURSE_KINDS = Object.freeze(['purse-deposit', 'purse-take', 'purse-adjust']);
/** History record for the purse. `plan` comes from planCoinMove or planPurseAdjust. A denied/timed-out take has moved: false. */
export function purseEntry({id, kind, approval, plan, user, actor = null, reason = '', worldTime = null, realTime = Date.now()} = {}) {
  if (!PURSE_KINDS.includes(kind)) throw new TypeError('Unknown purse history kind.');
  if (!HISTORY_APPROVALS.includes(approval)) throw new TypeError('Unknown history approval.');
  if (!plan || !COINS.includes(plan.coin)) throw new TypeError('A purse entry needs a coin plan.');
  return {id: String(id ?? `p${realTime}`), kind, approval, moved: approval !== 'denied' && approval !== 'timed-out',
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', actorId: str(actor?.id), actorName: str(actor?.name),
    coin: plan.coin, amount: plan.amount, op: kind === 'purse-adjust' ? plan.op : null,
    purseBefore: num(plan.purseBefore), purseAfter: num(plan.purseAfter), actorBefore: num(plan.actorBefore ?? null), actorAfter: num(plan.actorAfter ?? null),
    reason: String(reason ?? '').trim().slice(0, 240), undone: false, undo: [], worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** Whether the GM can still try Undo on this entry: GM adjustments and completed takes, once. */
export const purseUndoable = h => (h?.kind === 'purse-adjust' || (h?.kind === 'purse-take' && h.moved === true)) && !h.undone && Number.isFinite(h.purseAfter) && Number.isFinite(h.purseBefore);
/**
 * Undo decision, same refusal rules as gold awards: nothing goes negative and nothing is undone twice.
 * Adjust: put the purse back by the same difference (refused if those coins have since left the purse).
 * Take: move the coins from the character back to the purse (refused if the character no longer holds them).
 * `purseHas` / `actorHas` are current amounts (`undefined` = missing document, null = no dnd5e currency).
 */
export function planPurseUndo(entry, {purseHas, actorHas} = {}) {
  if (!PURSE_KINDS.includes(entry?.kind)) throw Error('That history entry is not a purse change.');
  if (entry.undone) throw Error('This purse change was already undone.');
  if (!purseUndoable(entry)) throw Error(entry.kind === 'purse-deposit' ? 'Deposits are not undone here; the player can take the coins back.' : 'This purse change cannot be undone.');
  const c = entry.coin, refuse = reason => ({ok: false, reason});
  if (purseHas === undefined) return refuse('The party stash no longer exists.');
  if (!Number.isFinite(purseHas)) return refuse(`The party purse has no dnd5e currency (system.currency.${c}).`);
  if (entry.kind === 'purse-adjust') {
    const delta = entry.purseAfter - entry.purseBefore, next = purseHas - delta;
    if (next < 0) return refuse(`The party purse has ${purseHas} ${c}, fewer than the ${delta} ${c} added.`);
    return {ok: true, reason: '', purseNext: next, change: -delta};
  }
  if (actorHas === undefined) return refuse(`${entry.actorName ?? 'The character'} no longer exists.`);
  if (!Number.isFinite(actorHas)) return refuse(`${entry.actorName} has no dnd5e ${coinWord(c)} (system.currency.${c}).`);
  if (actorHas < entry.amount) return refuse(`${entry.actorName} has ${actorHas} ${c}, fewer than the ${entry.amount} ${c} taken.`);
  return {ok: true, reason: '', purseNext: purseHas + entry.amount, actorNext: actorHas - entry.amount, change: entry.amount};
}
/** New entry with the undo attempt recorded (and marked undone when it worked); never mutates the input. */
export function applyPurseUndo(entry, result, {user, realTime = Date.now()} = {}) {
  return {...entry, undone: entry.undone || result.ok === true,
    undo: [...(entry.undo ?? []), {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime, ok: result.ok === true, reason: String(result.reason ?? '')}]};
}
/** History line for a purse entry. */
export function purseLine(h) {
  const amt = `${h.amount} ${h.coin}`, who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
  if (h.kind === 'purse-deposit') return `${who} put ${amt} in the party purse`;
  if (h.kind === 'purse-take') return h.moved ? `${who} took ${amt} from the party purse` : `${who} tried to take ${amt} from the party purse`;
  return h.op === 'set' ? `${h.userName} set the party purse ${h.coin} to ${h.amount}` : `${h.userName} ${h.op === 'add' ? 'added' : 'removed'} ${amt} ${h.op === 'add' ? 'to' : 'from'} the party purse`;
}

/* ---- 0.13.2: GM Setup "Use electrum" (world setting, default off). Off: ep is left out of every coin choice and
   coin display, except a balance that still holds ep, which keeps a dimmed ep line until the GM converts it.
   The purse still stores ep (dnd5e system.currency.ep); nothing is ever converted without the GM confirming. ---- */
export const ELECTRUM_OFF = 'Electrum is turned off in GM Setup.';
export const EP_IN_SP = 5, EP_IN_CP = 50;
export const CP_VALUE = Object.freeze({cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000});
/** Total value of a coin set in copper. */
export const coinValueCp = coins => COINS.reduce((n, c) => n + (Number(coins?.[c]) || 0) * CP_VALUE[c], 0);
/** Coins offered in a choice (Award Gold, Deposit/Take, Adjust): no ep while electrum is off. */
export const coinChoices = (electrum = true) => (electrum ? [...COINS] : COINS.filter(c => c !== 'ep'));
/** True when a balance still holds ep although electrum is off: show the dimmed ep line, never hide the money. */
export const strandedElectrum = (coins, electrum = true) => !electrum && Number(coins?.ep) > 0;
/** Coin counters to show for a balance. */
export const shownCoins = (coins, electrum = true) => (electrum || strandedElectrum(coins, electrum) ? [...COINS] : coinChoices(false));
/**
 * GM conversion of all the purse's electrum. to 'sp': each ep → 5 sp. to 'gp': each pair of ep → 1 gp and an odd
 * one → 5 sp. Value is kept exactly (1 ep = 5 sp = 50 cp); `coins` is the purse as readCoins gives it.
 */
export function planElectrumConvert({to, coins} = {}) {
  if (!['sp', 'gp'].includes(to)) throw Error('Convert electrum to silver (sp) or gold (gp).');
  if (!coins || typeof coins !== 'object') throw Error('The party purse has no dnd5e currency (system.currency).');
  const before = Object.fromEntries(COINS.map(c => [c, Number(coins[c]) || 0])), ep = before.ep;
  if (!Number.isInteger(ep) || ep < 1) throw Error('The party purse holds no electrum to convert.');
  const addGp = to === 'gp' ? Math.floor(ep / 2) : 0, addSp = to === 'gp' ? (ep % 2) * EP_IN_SP : ep * EP_IN_SP;
  const after = {...before, ep: 0, sp: before.sp + addSp, gp: before.gp + addGp};
  if (coinValueCp(before) !== coinValueCp(after)) throw Error('That conversion would change the purse value; nothing was changed.');
  return {to, ep, addSp, addGp, valueCp: ep * EP_IN_CP, before, after};
}
const gotText = (gp, sp) => [gp ? `${gp} gp` : '', sp ? `${sp} sp` : ''].filter(Boolean).join(' + ');
/** Confirmation preview lines for a conversion plan. */
export function convertPreview(plan) {
  const {before: b, after: a} = plan;
  return [`Convert ${plan.ep} ep → ${gotText(plan.addGp, plan.addSp)}.`, `Electrum: ${b.ep} → ${a.ep} ep`,
    ...(plan.addGp ? [`Gold: ${b.gp} → ${a.gp} gp`] : []), ...(plan.addSp ? [`Silver: ${b.sp} → ${a.sp} sp`] : []),
    `Value kept exactly: ${plan.valueCp} cp (1 ep = 5 sp = 50 cp). Total purse value ${coinValueCp(b)} cp before and after.`];
}
/** History record of a conversion; lives in the stash history next to the other purse rows. */
export function convertEntry({id, plan, user, reason = '', worldTime = null, realTime = Date.now()} = {}) {
  if (!plan?.ep) throw new TypeError('A conversion entry needs a conversion plan.');
  return {id: String(id ?? `x${realTime}`), kind: 'purse-convert', approval: 'gm', moved: true, userId: str(user?.id), userName: str(user?.name) ?? 'Unknown',
    coin: 'ep', amount: plan.ep, to: plan.to, addSp: plan.addSp, addGp: plan.addGp, valueCp: plan.valueCp, before: {...plan.before}, after: {...plan.after},
    reason: str(reason, 300) ?? '', worldTime: num(worldTime), realTime, undone: false, undo: []};
}
export const convertLine = h => `${h.userName} converted ${h.amount} ep to ${gotText(h.addGp, h.addSp)} in the party purse (value kept: ${h.valueCp} cp)`;
/** Undo puts the ep back and removes the coins it added; refused if those coins have since left the purse. */
export function planConvertUndo(entry, coins) {
  if (entry?.kind !== 'purse-convert') throw Error('That history entry is not an electrum conversion.');
  if (entry.undone) throw Error('This conversion was already undone.');
  if (coins === undefined) return {ok: false, reason: 'The party stash no longer exists.'};
  if (!coins) return {ok: false, reason: 'The party purse has no dnd5e currency (system.currency).'};
  if (coins.gp < entry.addGp) return {ok: false, reason: `The party purse has ${coins.gp} gp, fewer than the ${entry.addGp} gp the conversion added.`};
  if (coins.sp < entry.addSp) return {ok: false, reason: `The party purse has ${coins.sp} sp, fewer than the ${entry.addSp} sp the conversion added.`};
  return {ok: true, reason: '', next: {ep: coins.ep + entry.amount, sp: coins.sp - entry.addSp, gp: coins.gp - entry.addGp}};
}
export function applyConvertUndo(entry, result, {user, realTime = Date.now()} = {}) {
  const attempt = {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime, ok: result.ok, reason: result.reason ?? ''};
  return {...entry, undone: entry.undone || result.ok, undo: [...(entry.undo ?? []), attempt]};
}

const refuse = (reason, extra = {}) => ({ok: false, reason, ...extra});
/** Whole, non-negative counts for `list` (missing, blank, negative or broken counts read as 0). */
const coinSet = (coins, list) => Object.fromEntries(list.map(c => { const n = Math.floor(Number(coins?.[c])); return [c, Number.isFinite(n) && n > 0 ? n : 0]; }));
/** "2 gp 5 sp", largest coin first; "nothing" for none. */
/*
 * 0.24.0: the shared coin markup. Every place that shows coins (shop and merchant purses, the party purse,
 * prices, previews and chat cards) uses these, so styles/party-fund.css gives every coin the same icon, metal glow and
 * centred text. Electrum appears only where the caller shows it (shownCoins: while Use electrum is on, or dimmed
 * while a purse still holds some).
 */
const coinIcon = coin => `<span class="agpf-coin__icon" aria-hidden="true">${escapeHTML(String(coin).slice(0, 1).toUpperCase())}</span>`;
/**
 * One coin entry, on one line: the coin's icon, its name, the amount ("Copper 124"). 0.28.0: no abbreviation; the icon
 * is named (role img) so the coin is never told by its colour alone. `off`: electrum held while electrum is off.
 */
export function coinBoxHTML(coin, value, {off = false, note = ''} = {}) {
  const E = escapeHTML, label = COIN_LABELS[coin] ?? coin, n = value ?? 0;
  return `<div class="agpf-coin agpf-coin--${E(coin)}${off ? ' agpf-coin--off' : ''}" data-coin="${E(coin)}" role="group" aria-label="${E(label)}: ${E(n)}${note ? ` (${E(note)})` : ''}"><span class="agpf-coin__icon" role="img" aria-label="${E(label)} coin">${E(String(coin).slice(0, 1).toUpperCase())}</span><span class="agpf-coin__label">${E(label)}</span><strong class="agpf-coin__value">${E(n)}</strong></div>`;
}
/** A row of coin boxes for a purse (the coins shownCoins lists; electrum dimmed while it is off but still held). */
export function coinStripHTML(coins, electrum = false) {
  const stranded = strandedElectrum(coins, electrum);
  return `<div class="agpf-coins">${shownCoins(coins, electrum).map(c => coinBoxHTML(c, coins?.[c] ?? 0, {off: c === 'ep' && stranded, note: c === 'ep' && stranded ? 'electrum is off' : ''})).join('')}</div>`;
}
/** One inline coin chip ("12 gp"), same icon and glow as the boxes. */
export const coinChipHTML = (coin, n) => `<span class="agpf-coin-chip agpf-coin--${escapeHTML(coin)}" data-coin="${escapeHTML(coin)}">${coinIcon(coin)}<span>${escapeHTML(n)} ${escapeHTML(coin)}</span></span>`;
/** An amount text ("1 gp 5 sp") as coin chips; any other words stay as escaped text. */
export function coinChipsHTML(text) {
  const parts = String(text ?? '').split(/\b(\d+(?:\.\d+)?\s(?:cp|sp|ep|gp|pp))\b/);
  const out = parts.map((p, i) => { if (i % 2) { const [n, c] = p.split(/\s/); return coinChipHTML(c, n); } return escapeHTML(p); }).join('');
  return parts.length > 1 ? `<span class="agpf-coin-chips">${out}</span>` : out;
}
/* History (the fund log and the sales log), same style as purseEntry / purseLine. */
const payFromOk = p => { if (!['purse', 'actor'].includes(p)) throw new TypeError("payFrom must be 'purse' or 'actor'."); return p; };
/**
 * 0.25.0 Party Fund: a coin exchange. `quote` from exchangeQuote with the Party Fund fee. The fields are the ones the
 * History has always read (`serviceId` stays null and `serviceName` "Party Fund", so entries written by older versions
 * and new ones read alike).
 */
export const COIN_EXCHANGE = 'coin-exchange';
export function coinExchangeEntry({id, quote, payFrom, payer, user, worldTime = null, realTime = Date.now()} = {}) {
  if (!quote?.ok) throw new TypeError('An exchange entry needs a quote.');
  return {id: String(id ?? `x${realTime}`), kind: COIN_EXCHANGE, serviceId: null, serviceName: 'Party Fund',
    payFrom: payFromOk(payFrom), payerId: str(payer?.id), payerName: str(payer?.name), userId: str(user?.id), userName: str(user?.name) ?? 'Unknown',
    from: quote.from, to: quote.to, give: quote.give, fee: quote.fee, total: quote.total, receive: quote.receive,
    fromBefore: quote.fromBefore, fromAfter: quote.fromAfter, toBefore: quote.toBefore, toAfter: quote.toAfter, worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** "Alice changed 200 cp into 2 gp, Kestrel's coins". An entry kept from a retired Bank service also names where (`at <name>`). */
export const exchangeLine = h => `${h.userName} changed ${h.total} ${h.from} into ${h.receive} ${h.to}${h.kind === COIN_EXCHANGE ? '' : ` at ${h.serviceName}`}${h.fee ? ` (fee ${h.fee} ${h.from})` : ''}, ${h.payFrom === 'purse' ? 'party purse' : `${h.payerName ?? 'their own'}'s coins`}`;
/**
 * 0.25.0: what the Party Fund log lists from the fund log: coins in and out of the purse (deposits, takes, GM
 * adjustments, electrum conversions), coin exchanges (Party Fund, and the ones an older Bank service logged), and shop purchases and sales paid with the
 * party purse.
 */
export function fundLogEntry(h) {
  const k = h?.kind;
  if (PURSE_KINDS.includes(k) || k === 'purse-convert' || k === 'purse-pay' || k === COIN_EXCHANGE || k === 'bank-exchange') return true;
  return (k === 'shop-purchase' && h.payFrom === 'purse') || (k === 'shop-sale' && h.payTo === 'purse');
}
/** History line for a shop entry. */
export function shopLine(h) {
  const purse = h.payFrom === 'purse', own = `${h.payerName ?? 'their own'}'s coins`;
  if (h.kind === 'shop-purchase') {
    const who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
    return `${who} bought ${h.itemName}${h.quantity > 1 ? ` ×${h.quantity}` : ''} at ${h.shopName} for ${h.totalText}, paid from ${purse ? 'the party purse' : own}`;
  }
  if (h.kind === 'shop-sale') {
    const who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
    return `${who} sold ${h.itemName}${h.quantity > 1 ? ` ×${h.quantity}` : ''} to ${h.shopName} for ${h.totalText}, paid into ${h.payTo === 'purse' ? 'the party purse' : `${h.receiverName ?? 'their own'}'s coins`}`;
  }
  if (h.kind === 'bank-exchange' || h.kind === COIN_EXCHANGE) return exchangeLine(h);
  return '';
}

/**
 * 0.22.0: the chat card for a purchase, a sale or a coin exchange (an entry from shopPurchaseEntry, shopSaleEntry or
 * coinExchangeEntry), whispered to the player who made it and the GM. Names and the total as the shop shows it, no ids.
 */
export function tradeCardHTML(h) {
  const E = escapeHTML, purse = h?.payFrom === 'purse' || h?.payTo === 'purse';
  const li = (k, v) => `<li><strong>${E(k)}:</strong> ${E(v)}</li>`, money = (k, v, after = '') => `<li><strong>${E(k)}:</strong> ${coinChipsHTML(v)}${E(after)}</li>`;
  if (h?.kind === COIN_EXCHANGE) {
    return `<div class="ag-party-fund-trade"><h3>Coins changed (Party Fund)</h3><ul>${li('Who', h.userName)}${li('Character', purse ? 'Party purse' : h.payerName ?? 'Unknown')}
${money('Gave', `${h.total} ${h.from}`)}${money('Got', `${h.receive} ${h.to}`)}${h.fee ? money('Fee', `${h.fee} ${h.from}`, ' (included above)') : ''}</ul></div>`;
  }
  // 0.25.0: Party Fund deposit or take (a purseEntry that moved).
  if (h?.kind === 'purse-deposit' || h?.kind === 'purse-take') {
    const dep = h.kind === 'purse-deposit';
    return `<div class="ag-party-fund-trade"><h3>${dep ? 'Coins put in the party purse' : 'Coins taken from the party purse'}</h3><ul>${li('Who', h.userName)}${li('Character', h.actorName ?? 'Unknown')}
${money(dep ? 'Put in' : 'Took', `${h.amount} ${h.coin}`)}${Number.isFinite(h.purseAfter) ? money('Party purse now', `${h.purseAfter} ${h.coin}`) : ''}</ul></div>`;
  }
  const sale = h?.kind === 'shop-sale', item = `${h?.itemName ?? 'Unnamed Item'} ×${h?.quantity ?? 1}`;
  const paid = sale ? li('Paid into', purse ? 'the party purse' : `${h.receiverName ?? 'their own'}'s coins`) : li('Paid from', purse ? 'the party purse' : `${h.payerName ?? 'their own'}'s coins`);
  return `<div class="ag-party-fund-trade"><h3>${sale ? 'Sold to' : 'Bought at'} ${E(h?.shopName)}</h3><ul>${li(sale ? 'Seller' : 'Buyer', h?.userName)}${li('Character', h?.actorName ?? 'Unknown')}
${li(sale ? 'Sold' : 'Bought', item)}${money('Total', h?.totalText)}${paid}</ul></div>`;
}

/**
 * Coin exchange (§7b): the player asks to receive `receive` of `to` and pays in `from` at the standard rates, exactly.
 * The fee (0–50 %) is in the from coin, rounded up, on top. `hold` is the chosen actor's coins.
 */
export function exchangeQuote({hold, from, to, receive, feePercent = 0, electrum = false} = {}) {
  const use = coinChoices(electrum);
  for (const c of [from, to]) if (!use.includes(c)) return refuse(c === 'ep' ? ELECTRUM_OFF : `Choose a coin: ${use.join(', ')}.`);
  if (from === to) return refuse('Choose two different coins.');
  const r = Number(receive);
  if (receive === '' || receive === null || !Number.isInteger(r) || r < 1 || r > GOLD_MAX) return refuse('Ask for a whole number of coins, 1 or more.');
  const fee = Number(feePercent);
  if (!Number.isInteger(fee) || fee < 0 || fee > 50) return refuse('The exchange fee must be a whole number from 0 to 50.');
  const value = r * CP_VALUE[to];
  if (value % CP_VALUE[from]) { const g = (a, b) => (b ? g(b, a % b) : a); return refuse(`Ask for a multiple of ${CP_VALUE[from] / g(CP_VALUE[from], CP_VALUE[to])} ${to}`); }
  if (!hold || typeof hold !== 'object') return refuse("Those coins can't be read (no dnd5e currency).");
  const give = value / CP_VALUE[from], feeCoins = Math.floor((give * fee + 99) / 100), total = give + feeCoins, h = coinSet(hold, [from, to]);
  if (h[from] < total) return refuse(`Not enough ${coinWord(from)}: ${h[from]} ${from} held, ${total} ${from} needed.`);
  return {ok: true, from, to, give, fee: feeCoins, total, receive: r, fromBefore: h[from], fromAfter: h[from] - total, toBefore: h[to], toAfter: h[to] + r};
}
/** "Changed 200 cp into 2 gp for [TEST] Kestrel." (fee named when there is one). */
export const exchangeText = (q, whoseName) => `Changed ${q.total} ${q.from} into ${q.receive} ${q.to}${q.fee ? ` (fee ${q.fee} ${q.from})` : ''} for ${whoseName}.`;

/*
 * One-step payment from the party purse (api.purse.pay). The coins are chosen the way Ashen Gate | Merchants pays a shop
 * (planShopPayment): the price coin (gp) first, then the smaller coins, then the smallest larger coin that covers what is
 * left. Change is given largest coin first, never electrum, and is unlimited (whoever is paid hands it back). Electrum pays
 * only while Use electrum is on; electrum held while it is off is left as it is. Pure: no Foundry globals.
 */
export const PURSE_PAY = 'purse-pay';
const PAY_CHANGE_COINS = Object.freeze(['pp', 'gp', 'sp', 'cp']);
const byValueDesc = list => [...list].sort((a, b) => CP_VALUE[b] - CP_VALUE[a]);
const zeroCoins = () => Object.fromEntries(COINS.map(c => [c, 0]));
/** "15 gp 5 sp" for an amount in copper (gp, sp, cp: how prices read); "0 cp" for none. */
export const cpPriceText = cp => { const n = Math.max(0, Math.floor(Number(cp) || 0)), gp = Math.floor(n / 100), sp = Math.floor((n % 100) / 10), c = n % 10;
  return [gp ? `${gp} gp` : '', sp ? `${sp} sp` : '', c ? `${c} cp` : ''].filter(Boolean).join(' ') || '0 cp'; };
/** "1 pp 5 gp", largest coin first; "nothing" for none. */
export const coinsListText = coins => byValueDesc(COINS).filter(c => Number(coins?.[c]) > 0).map(c => `${coins[c]} ${c}`).join(' ') || 'nothing';
const payRefusal = (error, message) => ({ok: false, error, message});
/**
 * The plan for paying `amountCp` from `coins` (the purse as readCoins gives it). → {ok: true, amountCp, paid, change, before, after}
 * (all five coins each) or {ok: false, error: 'no-stash' | 'bad' | 'short', message}. Zero is refused ('bad'): there is nothing to pay.
 */
export function planPursePay({coins, amountCp, priceCoin = 'gp', electrum = false} = {}) {
  if (!coins || typeof coins !== 'object') return payRefusal('no-stash', 'The party purse has no dnd5e currency (system.currency).');
  if (!Number.isSafeInteger(amountCp) || amountCp < 1) return payRefusal('bad', 'The amount must be a whole number of copper (amountCp), 1 or more.');
  const use = coinChoices(electrum), before = coinSet(coins, COINS), have = coinSet(coins, use);
  const start = use.includes(priceCoin) ? priceCoin : priceCoin === 'ep' ? 'sp' : null;
  if (!start) return payRefusal('bad', `The price coin must be one of ${use.join(', ')}.`);
  const heldCp = coinValueCp(have);
  if (heldCp < amountCp) return payRefusal('short', `The party purse holds ${cpPriceText(heldCp)}, less than ${cpPriceText(amountCp)}.`);
  const given = zeroCoins();
  let rem = amountCp;
  for (const c of byValueDesc(use.filter(c => CP_VALUE[c] <= CP_VALUE[start]))) {
    const n = Math.min(have[c], Math.floor(rem / CP_VALUE[c])); given[c] += n; rem -= n * CP_VALUE[c];
  }
  while (rem > 0) {
    const left = use.filter(c => have[c] > given[c]), cover = left.filter(c => CP_VALUE[c] >= rem);
    if (cover.length) { const c = cover.sort((a, b) => CP_VALUE[a] - CP_VALUE[b])[0]; given[c] += 1; rem -= CP_VALUE[c]; continue; }
    const c = byValueDesc(left)[0], n = Math.min(have[c] - given[c], Math.floor(rem / CP_VALUE[c]));
    given[c] += n; rem -= n * CP_VALUE[c];
  }
  const back = zeroCoins();
  let owed = -rem;
  for (const c of PAY_CHANGE_COINS) { back[c] = Math.floor(owed / CP_VALUE[c]); owed -= back[c] * CP_VALUE[c]; }
  // Net per coin: a coin never goes out and straight back.
  const net = Object.fromEntries(COINS.map(c => [c, back[c] - given[c]]));
  const paid = Object.fromEntries(COINS.map(c => [c, Math.max(0, -net[c])])), change = Object.fromEntries(COINS.map(c => [c, Math.max(0, net[c])]));
  const after = Object.fromEntries(COINS.map(c => [c, before[c] + net[c]]));
  if (coinValueCp(before) - coinValueCp(after) !== amountCp || COINS.some(c => after[c] < 0)) return payRefusal('bad', 'That payment does not add up; nothing was taken.');
  return {ok: true, amountCp, paid, change, before, after};
}
/** Fund-log entry for a payment (one per payment). `source` names the caller (e.g. Downtime), shown in the History. */
export function payEntry({id, plan, user, reason = '', source = '', worldTime = null, realTime = Date.now()} = {}) {
  if (!plan?.ok) throw new TypeError('A payment entry needs a payment plan.');
  return {id: String(id ?? `pay${realTime}`), kind: PURSE_PAY, approval: 'gm', moved: true, userId: str(user?.id), userName: str(user?.name) ?? 'Unknown',
    amountCp: plan.amountCp, paid: {...plan.paid}, change: {...plan.change}, before: {...plan.before}, after: {...plan.after},
    reason: String(reason ?? '').trim().slice(0, 240), source: String(source ?? '').trim().slice(0, 80),
    undone: false, undo: [], worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
export const payUndoable = h => h?.kind === PURSE_PAY && h.moved === true && !h.undone && h.paid && typeof h.paid === 'object';
export const payLine = h => `${h.userName} paid ${cpPriceText(h.amountCp)} from the party purse${h.source ? ` (${h.source})` : ''}`;
/** "Paid 1 pp · change 8 gp 5 sp" */
export const payDetailText = h => `Paid ${coinsListText(h.paid)}${coinsListText(h.change) !== 'nothing' ? ` · change ${coinsListText(h.change)}` : ''}`;
/**
 * Undo puts the paid coins back and takes the change out again, in one update. Refused (nothing changes) if the purse no longer
 * holds the change. `coins` is the purse now (undefined = no stash, null = no dnd5e currency).
 */
export function planPayUndo(entry, coins) {
  if (entry?.kind !== PURSE_PAY) throw Error('That history entry is not a payment.');
  if (entry.undone) throw Error('This payment was already undone.');
  if (!payUndoable(entry)) throw Error('This payment cannot be undone.');
  if (coins === undefined) return {ok: false, reason: 'The party stash no longer exists.'};
  if (!coins) return {ok: false, reason: 'The party purse has no dnd5e currency (system.currency).'};
  const now = coinSet(coins, COINS), next = {};
  for (const c of COINS) {
    const p = Math.max(0, Math.floor(Number(entry.paid?.[c]) || 0)), b = Math.max(0, Math.floor(Number(entry.change?.[c]) || 0));
    if (!p && !b) continue;
    if (now[c] + p - b < 0) return {ok: false, reason: `The party purse has ${now[c]} ${c}, fewer than the ${b} ${c} change the payment gave.`};
    next[c] = now[c] + p - b;
  }
  return {ok: true, reason: '', next};
}
export const applyPayUndo = (entry, result, opts) => applyConvertUndo(entry, result, opts);
