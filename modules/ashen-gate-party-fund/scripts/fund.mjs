/**
 * The Party Fund: the party's shared purse (dnd5e `system.currency` on the party stash Actor), its coin moves, the GM's Adjust,
 * Undo, the electrum conversion, the fund log, and the Purse tab. The purse is the coins of the stash Actor (state.mjs finds it by
 * its marker flag; its items are the stash, stash.mjs).
 *
 * Coins move one update per document, only `system.currency.<coin>`; the primary GM client does it for players. Each change is
 * queued so two moves never read the same total, and logged in this module's fund log (setting `fundLog`).
 */
import {ID, COINS, COIN_LABELS, CONSENT_TIMEOUT_MS, FUND_LOG_CAP, PURSE_KINDS, COIN_EXCHANGE, coinChoices, readCoin, readCoins, strandedElectrum,
  planCoinMove, planPurseAdjust, purseEntry, purseUndoable, planPurseUndo, applyPurseUndo, purseLine, planElectrumConvert, convertPreview, convertEntry,
  planConvertUndo, applyConvertUndo, convertLine, consentVoters, createPoll, coinStripHTML, shopLine, approvalLabel,
  appendFundLog, PURSE_PAY, planPursePay, payEntry, payUndoable, payLine, payDetailText, planPayUndo, applyPayUndo, escapeHTML as E} from './core.mjs';
import {electrumOn} from './electrum.mjs';
import {isGM, accessFor, fundActor, fundEnabled, fundVisible, purseVoteRequired, fundGate, takers, isOwned, targetActor, queueLog, queuePurse, rawLog, logFund, fundLog} from './state.mjs';
import {postTradeCard} from './trade.mjs';
import {requestGM, runConsent} from './socket.mjs';
import {formDialog, confirmDialog} from './ag-dialogs.mjs';
import {button, emptyState, rowHTML, leadIcon} from './ui-parts.mjs';
import {createStashAction} from './stash-view.mjs';
import {exchangeHTML} from './party-fund.mjs';
export {fundActor, fundEnabled, fundVisible, purseVoteRequired, fundGate, takers, queuePurse, logFund, fundLog};
export {clearFundLog} from './state.mjs';

const warn = (...a) => console.warn(`[${ID}]`, ...a);

/* ---------- The purse ---------- */
const coinKey = coin => `system.currency.${coin}`;
function purseStash() {
  const stash = fundActor();
  if (!stash) throw Error('There is no party purse yet. The GM creates the stash in the Party Fund (Purse or Items tab).');
  if (!readCoins(stash)) throw Error('The stash has no dnd5e currency (system.currency).');
  return stash;
}
const newPurseEntry = args => purseEntry({id: crypto.randomUUID(), worldTime: game.time?.worldTime ?? null, realTime: Date.now(), ...args});
/** API: the purse totals, {cp,sp,ep,gp,pp}. Players see them while the Party Fund is on for them. */
export function purseTotals() {
  if (!isGM()) fundGate(game.user);
  return readCoins(purseStash());
}
/** Gives `amount` to `to` first, then takes it from `from`; if the second update fails the first is put back. */
async function moveCoins(from, to, coin, {fromAfter, toAfter, toBefore}) {
  await to.update({[coinKey(coin)]: toAfter});
  try { await from.update({[coinKey(coin)]: fromAfter}); }
  catch (e) { await to.update({[coinKey(coin)]: toBefore}).catch(err => console.error(`[${ID}] Could not restore ${to.name} ${coin}`, err)); throw e; }
}
function purseActor(actorId, user) {
  const actor = targetActor(actorId), stash = fundActor();
  if (!actor || actor.id === stash?.id) throw Error('Choose a character.');
  if (!(user.isGM || actor.testUserPermission?.(user, 'OWNER'))) throw Error(`You do not own ${actor.name}.`);
  return actor;
}
const planMove = (kind, actor, stash, coin, amount) => planCoinMove({kind, coin, amount, actorHas: readCoin(actor, coin), purseHas: readCoin(stash, coin), actorName: actor.name, electrum: electrumOn()});
export async function executePurseDeposit({actorId, coin, amount}, user) {
  fundGate(user);
  const stash = purseStash(), actor = purseActor(actorId, user);
  planMove('deposit', actor, stash, coin, amount);
  const plan = await queuePurse(async () => {
    const p = planMove('deposit', actor, stash, coin, amount);
    await moveCoins(actor, stash, coin, {fromAfter: p.actorAfter, toAfter: p.purseAfter, toBefore: p.purseBefore});
    return p;
  });
  const entry = newPurseEntry({kind: 'purse-deposit', approval: user.isGM ? 'gm' : 'not-required', plan, user, actor});
  await logFund(entry).catch(e => warn(`Could not write the fund log: ${e.message}`));
  postTradeCard(entry, user); // whispered to the player and the GM
  return `${actor.name} put ${plan.amount} ${coin} in the party purse.`;
}
const takingCoins = new Set();
export async function executePurseTake({actorId, coin, amount}, user) {
  fundGate(user);
  const stash = purseStash(), actor = purseActor(actorId, user), first = planMove('take', actor, stash, coin, amount);
  let approval = 'gm';
  if (!user.isGM) {
    if (takingCoins.has(user.id)) throw Error('You already have a purse request waiting for the party.');
    takingCoins.add(user.id);
    try {
      if (!purseVoteRequired()) approval = 'not-required';
      else {
        const outcome = await runConsent(createPoll({id: crypto.randomUUID(), requesterId: user.id, voters: consentVoters(game.users, user.id)}),
          {purpose: 'coins', requester: user.name, item: `${first.amount} ${coin}`, quantity: 1, actor: actor.name});
        if (outcome !== 'approved') {
          await logFund(newPurseEntry({kind: 'purse-take', approval: outcome === 'denied' ? 'denied' : 'timed-out', plan: first, user, actor})).catch(() => {});
          throw Error(outcome === 'denied' ? `The party denied taking ${first.amount} ${coin}. It stays in the purse.` : `Not every player answered in time. The ${first.amount} ${coin} stays in the purse.`);
        }
        approval = 'accepted';
      }
    } finally { takingCoins.delete(user.id); }
  }
  // Re-read after the vote: the purse may have changed while the party was deciding.
  const plan = await queuePurse(async () => {
    const p = planMove('take', actor, stash, coin, amount);
    await moveCoins(stash, actor, coin, {fromAfter: p.purseAfter, toAfter: p.actorAfter, toBefore: p.actorBefore});
    return p;
  });
  const entry = newPurseEntry({kind: 'purse-take', approval, plan, user, actor});
  await logFund(entry).catch(e => warn(`Could not write the fund log: ${e.message}`));
  postTradeCard(entry, user);
  return `${actor.name} took ${plan.amount} ${coin} from the party purse.`;
}
/** API: a player's (or the GM's) coin moves. A player asks the primary GM client. */
export async function depositCoins({actorId, coin, amount} = {}) {
  if (isGM()) return executePurseDeposit({actorId, coin, amount}, game.user);
  fundGate(game.user);
  const actor = game.actors.get(actorId), stash = purseStash();
  if (!isOwned(actor)) throw Error('Choose a character you own.');
  planMove('deposit', actor, stash, coin, amount);
  return requestGM('purse-deposit', {actorId, coin, amount: Number(amount)});
}
export async function takeCoins({actorId, coin, amount} = {}) {
  if (isGM()) return executePurseTake({actorId, coin, amount}, game.user);
  fundGate(game.user);
  const actor = game.actors.get(actorId), stash = purseStash();
  if (!isOwned(actor)) throw Error('Choose a character you own.');
  planMove('take', actor, stash, coin, amount);
  if (purseVoteRequired()) ui.notifications?.info('Asking the party to approve…');
  return requestGM('purse-take', {actorId, coin, amount: Number(amount)}, CONSENT_TIMEOUT_MS + 15000);
}
/** API: GM-only purse change: op 'add' | 'remove' | 'set', with an optional reason. */
export async function adjustPurse({coin, op, amount, reason = ''} = {}) {
  if (!isGM()) throw Error('GM only.');
  const stash = purseStash();
  const plan = await queuePurse(async () => {
    const p = planPurseAdjust({op, coin, amount, purseHas: readCoin(stash, coin), electrum: electrumOn()});
    await stash.update({[coinKey(coin)]: p.purseAfter});
    return p;
  });
  const entry = await logFund(newPurseEntry({kind: 'purse-adjust', approval: 'gm', plan, user: game.user, reason}));
  return structuredClone(entry);
}
/**
 * API (ag-party-fund-purse/1): pays a whole amount in copper from the party purse, choosing the coins and giving change (planPursePay),
 * in one stash update, logged as one fund-log entry (`purse-pay`, with Undo). GM only, like adjust. Never throws for a normal refusal:
 * → {ok: true, paid, change, before, after, entryId} or {ok: false, error: 'short' | 'denied' | 'no-stash' | 'bad', message}.
 */
export async function payFromPurse({amountCp, reason = '', source = ''} = {}) {
  const no = (error, message) => ({ok: false, error, message});
  if (!isGM()) return no('denied', 'Only the GM can pay from the party purse.');
  if (!Number.isSafeInteger(amountCp) || amountCp < 1) return no('bad', 'The amount must be a whole number of copper (amountCp), 1 or more.');
  if ((reason != null && typeof reason !== 'string') || (source != null && typeof source !== 'string')) return no('bad', 'The reason and source must be text.');
  const stash = fundActor();
  if (!stash || !readCoins(stash)) return no('no-stash', stash ? 'The stash has no dnd5e currency (system.currency).' : 'There is no party purse yet. The GM creates the stash in the Party Fund.');
  const plan = await queuePurse(async () => {
    const p = planPursePay({coins: readCoins(stash), amountCp, electrum: electrumOn()});
    if (!p.ok) return p;
    // One update: only the coins that change.
    await stash.update(Object.fromEntries(COINS.filter(c => p.after[c] !== p.before[c]).map(c => [coinKey(c), p.after[c]])));
    return p;
  });
  if (!plan.ok) return no(plan.error, plan.message);
  const entry = payEntry({id: crypto.randomUUID(), plan, user: game.user, reason: reason ?? '', source: source ?? '', worldTime: game.time?.worldTime ?? null, realTime: Date.now()});
  const out = {ok: true, paid: {...plan.paid}, change: {...plan.change}, before: {...plan.before}, after: {...plan.after}, entryId: entry.id};
  try { await logFund(entry); } catch (e) { warn(`Could not write the fund log: ${e?.message ?? e}`); out.warning = 'The coins were taken, but the fund log could not be written.'; }
  return out;
}
/** Undo of a payment: the paid coins back, the change out, in one update; refused (and the refusal logged) if the change has left the purse. */
async function undoPay(entry) {
  const stash = fundActor(), r = planPayUndo(entry, stash ? readCoins(stash) : undefined);
  if (r.ok) { try { await stash.update(Object.fromEntries(Object.entries(r.next).map(([c, n]) => [coinKey(c), n]))); } catch (e) { r.ok = false; r.reason = e?.message ?? String(e); } }
  const next = applyPayUndo(entry, r, {user: game.user, realTime: Date.now()});
  await game.settings.set(ID, 'fundLog', rawLog().map(h => h?.id === entry.id ? next : h));
  return {ok: r.ok, reason: r.reason ?? '', change: 0};
}
/** API: GM-only Undo of a purse adjustment, a completed take or a payment; refused (and the refusal logged) when it would go negative. */
export async function undoPurseEntry(entryId) {
  if (!isGM()) throw Error('GM only.');
  return queuePurse(() => queueLog(async () => {
    const entry = rawLog().find(h => h?.id === entryId);
    if (!entry) throw Error('That purse change is no longer in the fund log.');
    if (entry.kind === PURSE_PAY) return undoPay(entry);
    const stash = fundActor(), actor = entry.actorId ? game.actors.get(entry.actorId) : null;
    const r = planPurseUndo(entry, {purseHas: stash ? readCoin(stash, entry.coin) : undefined, actorHas: actor ? readCoin(actor, entry.coin) : undefined});
    if (r.ok) {
      try {
        if (entry.kind === 'purse-adjust') await stash.update({[coinKey(entry.coin)]: r.purseNext});
        else await moveCoins(actor, stash, entry.coin, {fromAfter: r.actorNext, toAfter: r.purseNext, toBefore: readCoin(stash, entry.coin)});
      } catch (e) { r.ok = false; r.reason = e?.message ?? String(e); }
    }
    const next = applyPurseUndo(entry, r, {user: game.user, realTime: Date.now()});
    await game.settings.set(ID, 'fundLog', rawLog().map(h => h?.id === entryId ? next : h));
    return {ok: r.ok, reason: r.reason, coin: entry.coin, change: r.ok ? r.change : 0};
  }));
}
export async function adjustPurseDialog() {
  if (!isGM()) throw Error('GM only.');
  const now = readCoins(purseStash());
  const form = await formDialog('Adjust Party Purse', [
    {name: 'coin', label: 'Coin', type: 'select', value: 'gp', options: coinChoices(electrumOn()).map(c => ({value: c, label: `${COIN_LABELS[c]} (${c}): ${now[c]}`}))},
    {name: 'op', label: 'Change', type: 'select', value: 'add', options: [{value: 'add', label: 'Add'}, {value: 'remove', label: 'Remove'}, {value: 'set', label: 'Set to'}]},
    {name: 'amount', label: 'Amount', type: 'number', value: ''},
    {name: 'reason', label: 'Reason (optional)', type: 'text', value: ''}
  ], {ok: 'Review Change'});
  if (!form) return null;
  const coin = COINS.includes(form.coin) ? form.coin : 'gp', op = ['add', 'remove', 'set'].includes(form.op) ? form.op : 'add';
  const plan = planPurseAdjust({op, coin, amount: form.amount, purseHas: now[coin], electrum: electrumOn()});
  if (!await confirmDialog(`Party purse ${COIN_LABELS[coin]}: ${plan.purseBefore} → ${plan.purseAfter} ${coin}.${form.reason?.trim() ? `\nReason: ${form.reason.trim()}` : ''}`, {title: 'Adjust the party purse?', yes: `Set purse to ${plan.purseAfter} ${coin}`})) return null;
  const entry = await adjustPurse({coin, op, amount: form.amount, reason: form.reason ?? ''});
  ui.notifications?.info(`Party purse ${coin}: ${entry.purseBefore} → ${entry.purseAfter}.`);
  return entry;
}
/** GM only: converts all the purse's electrum to 'sp' or 'gp' (value kept exactly), one stash update, logged with Undo. expectEp: refuse if the purse no longer holds what the preview showed. */
export async function convertElectrum({to, reason = '', expectEp} = {}) {
  if (!isGM()) throw Error('GM only.');
  const stash = purseStash();
  const plan = await queuePurse(async () => {
    const p = planElectrumConvert({to, coins: readCoins(stash)});
    if (expectEp !== undefined && p.ep !== expectEp) throw Error(`The purse electrum changed (now ${p.ep} ep); nothing was converted. Review the conversion again.`);
    await stash.update({[coinKey('ep')]: p.after.ep, [coinKey('sp')]: p.after.sp, [coinKey('gp')]: p.after.gp});
    return p;
  });
  const entry = await queueLog(async () => {
    const e = convertEntry({id: crypto.randomUUID(), plan, user: game.user, reason, worldTime: game.time?.worldTime ?? null, realTime: Date.now()});
    await game.settings.set(ID, 'fundLog', appendFundLog(rawLog(), e, FUND_LOG_CAP));
    return e;
  });
  return structuredClone(entry);
}
/** GM only: Undo a conversion; refused (and logged) if the silver/gold it added has left the purse. */
export async function undoElectrumConvert(entryId) {
  if (!isGM()) throw Error('GM only.');
  return queuePurse(() => queueLog(async () => {
    const entry = rawLog().find(h => h?.id === entryId);
    if (!entry) throw Error('That conversion is no longer in the fund log.');
    const stash = fundActor(), r = planConvertUndo(entry, stash ? readCoins(stash) : undefined);
    if (r.ok) { try { await stash.update({[coinKey('ep')]: r.next.ep, [coinKey('sp')]: r.next.sp, [coinKey('gp')]: r.next.gp}); } catch (e) { r.ok = false; r.reason = e?.message ?? String(e); } }
    const next = applyConvertUndo(entry, r, {user: game.user, realTime: Date.now()});
    await game.settings.set(ID, 'fundLog', rawLog().map(h => h?.id === entryId ? next : h));
    return {ok: r.ok, reason: r.reason};
  }));
}
export async function convertElectrumDialog() {
  if (!isGM()) throw Error('GM only.');
  const now = readCoins(purseStash());
  if (!(now.ep > 0)) throw Error('The party purse holds no electrum to convert.');
  const form = await formDialog('Convert Electrum', [
    {name: 'to', label: `Convert all ${now.ep} ep to`, type: 'select', value: 'gp', options: [{value: 'gp', label: 'Gold (2 ep = 1 gp; an odd one becomes 5 sp)'}, {value: 'sp', label: 'Silver (1 ep = 5 sp)'}]},
    {name: 'reason', label: 'Reason (optional)', type: 'text', value: ''}
  ], {ok: 'Review Conversion'});
  if (!form) return null;
  const plan = planElectrumConvert({to: form.to === 'sp' ? 'sp' : 'gp', coins: now});
  if (!await confirmDialog(convertPreview(plan).join('\n'), {title: 'Convert electrum?', yes: `Convert ${plan.ep} ep`})) return null;
  const entry = await convertElectrum({to: plan.to, reason: form.reason ?? '', expectEp: plan.ep});
  ui.notifications?.info(`${convertLine(entry)}.`);
  return entry;
}

/* ---------- Views ---------- */
const option = (id, title, selected) => `<option value="${E(id)}" ${id === selected ? 'selected' : ''}>${E(title)}</option>`;
const empty = (title, text = '', opts) => emptyState(title, text, opts);
/**
 * The purse card: title, coins, the electrum note, (embed) the Character/Coin/Amount/Deposit/Take form (`move`), (GM) Adjust /
 * Convert and a one-line caption. In the markup the GM tools come after the form, so Tab goes Character, Coin, Amount, Deposit,
 * Take, Adjust.
 */
export function purseStrip(app, list, target, {move: withMove = true, award = false} = {}) {
  const stash = fundActor();
  if (!stash) return '';
  const coins = readCoins(stash);
  if (!coins) return `<section class="agpf-purse" aria-label="Party purse"><h3 class="agpf-purse__title">Party purse</h3>${empty('No purse', 'The stash Actor has no dnd5e currency, so there is no purse.')}</section>`;
  const ep = electrumOn(), stranded = strandedElectrum(coins, ep), choices = coinChoices(ep);
  if (!choices.includes(app.purseCoin)) app.purseCoin = 'gp';
  const coinSel = `<label class="ag-field agpf-purse-coin">Coin<select id="agpf-purse-coin">${choices.map(c => option(c, COIN_LABELS[c], app.purseCoin)).join('')}</select></label>`;
  const move = withMove && list.length ? `<div class="agpf-purse-move" role="group" aria-label="Deposit or take coins"><label class="ag-field agpf-purse-who">Character<select id="agpf-purse-actor">${list.map(a => option(a.id, `${a.name} (${readCoin(a, app.purseCoin) ?? '—'} ${app.purseCoin})`, target)).join('')}</select></label>${coinSel}<label class="ag-field agpf-purse-amount">Amount<input type="number" id="agpf-purse-amount" min="1" step="1" value="${E(app.purseAmount)}" inputmode="numeric"></label><div class="agpf-actions agpf-purse-buttons">${button('purse-deposit', 'Deposit', {kind: 'sm', attrs: 'data-purse-move="deposit"'})}${button('purse-take', 'Take', {kind: 'sm', attrs: 'data-purse-move="take"'})}</div></div>` : '';
  const gm = isGM() ? `<div class="agpf-purse-tools">${stranded ? button('purse-convert', 'Convert electrum to silver or gold…', {kind: 'sm'}) : ''}${button('purse-adjust', 'Adjust purse…', {kind: 'sm'})}${award ? button('gold-award', 'Award Gold…', {kind: 'sm', icon: 'fa-coins'}) : ''}</div>` : '';
  const epNote = stranded ? `<p class="ag-notice ag-notice--warn agpf-ep-note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span>The purse still holds ${E(coins.ep)} electrum (ep), worth ${E(coins.ep * 5)} sp. Electrum is off, so it can't be moved here; ${isGM() ? 'use <strong>Convert electrum to silver or gold…</strong> (value kept exactly, undo in the log) or turn electrum back on in GM Setup.' : 'the GM can convert it.'}</span></p>` : '';
  const note = !withMove ? '' : isGM() ? `<p class="agpf-note agpf-purse-caption">Coin vote: ${purseVoteRequired() ? 'on' : 'off'} (change it in GM Setup).</p>` : `<p class="agpf-note agpf-purse-caption">Deposit moves coins from your character to the purse${purseVoteRequired() ? '; Take needs every other connected player to accept' : ''}. Coins are never converted unless the GM does it.</p>`;
  return `<section class="agpf-purse" aria-label="Party purse"><h3 class="agpf-purse__title">Party purse</h3>${coinStripHTML(coins, ep)}${epNote}${move}${gm}${note}</section>`;
}
const FUND_ACTIONS = [['deposit', 'Deposit'], ['take', 'Take'], ['exchange', 'Change coins']];
function fundForm(app, list, target) {
  const stash = fundActor(), coins = stash ? readCoins(stash) : null, ep = electrumOn(), choices = coinChoices(ep);
  if (!choices.includes(app.purseCoin)) app.purseCoin = 'gp';
  const actions = list.length ? FUND_ACTIONS : FUND_ACTIONS.filter(([id]) => id === 'exchange');
  const act = actions.some(([id]) => id === app.fundAction) ? app.fundAction : actions[0][0];
  const seg = `<div class="ag-segmented agpf-fund-actions" role="radiogroup" aria-label="What to do with coins">${actions.map(([id, label]) => `<button type="button" role="radio" data-fund-action="${id}" aria-checked="${act === id}">${label}</button>`).join('')}</div>`;
  if (act === 'exchange') return seg + exchangeHTML(app, {whoseSwitch: true});
  const actor = list.find(a => a.id === target), take = act === 'take';
  const held = c => take ? (coins?.[c] ?? 0) : (readCoin(actor, c) ?? '—');
  const coinSel = `<label class="ag-field">Coin<select id="agpf-purse-coin">${choices.map(c => option(c, `${COIN_LABELS[c]} (${c}): ${held(c)}`, app.purseCoin)).join('')}</select><span class="ag-field__hint">${take ? 'In the party purse.' : `${E(actor?.name ?? '')} holds.`}</span></label>`;
  const vote = take && !isGM() && purseVoteRequired() ? '<p class="ag-field__hint">Every other connected player must accept before the coins leave the purse.</p>' : '';
  return `${seg}<section class="agpf-fund-form" aria-label="${take ? 'Take coins' : 'Deposit coins'}"><div class="ag-form-grid">${coinSel}<label class="ag-field">Amount<input type="number" id="agpf-purse-amount" min="1" step="1" value="${E(app.purseAmount)}" inputmode="numeric"></label></div>${vote}<div class="agpf-actions">${take ? button('purse-take', 'Take coins', {kind: 'primary', icon: 'fa-hand-holding-dollar', attrs: 'data-purse-move="take"'}) : button('purse-deposit', 'Deposit coins', {kind: 'primary', icon: 'fa-piggy-bank', attrs: 'data-purse-move="deposit"'})}</div></section>`;
}
/* Extra lines for a log row (shown in the kit row's meta; the GM's Undo sits in the row's end). */
const logLine = (text, note = false) => `<span class="agpf-log-line${note ? ' agpf-log-line--note' : ''}">${E(text)}</span>`;
function convertDetail(h) {
  const b = h.before ?? {}, a = h.after ?? {}, parts = [`Purse ${b.ep} → ${a.ep} ep`, ...(h.addGp ? [`${b.gp} → ${a.gp} gp`] : []), ...(h.addSp ? [`${b.sp} → ${a.sp} sp`] : [])];
  if (h.undone) parts.push('undone');
  const refused = (h.undo ?? []).filter(u => !u.ok).map(u => u.reason).filter(Boolean);
  return `${h.reason ? logLine(h.reason) : ''}${logLine(parts.join(' · '))}${isGM() && refused.length && !h.undone ? logLine(`Last undo refused: ${refused.at(-1)}`, true) : ''}`;
}
function payDetail(h) {
  const refused = (h.undo ?? []).filter(u => !u.ok).map(u => u.reason).filter(Boolean);
  return `${h.reason ? logLine(h.reason) : ''}${logLine(`${payDetailText(h)}${h.undone ? ' · undone' : ''}`)}${isGM() && refused.length && !h.undone ? logLine(`Last undo refused: ${refused.at(-1)}`, true) : ''}`;
}
function purseDetail(h) {
  if (h.kind === 'purse-convert') return convertDetail(h);
  if (h.kind === PURSE_PAY) return payDetail(h);
  if (h.kind === 'bank-exchange' || h.kind === COIN_EXCHANGE) return Number.isFinite(h.fromBefore) ? logLine(`${h.payFrom === 'purse' ? 'Purse' : h.payerName} ${h.fromBefore} → ${h.fromAfter} ${h.from} · ${h.toBefore} → ${h.toAfter} ${h.to}`) : '';
  if (!PURSE_KINDS.includes(h.kind)) return '';
  const parts = [];
  if (h.moved && Number.isFinite(h.purseBefore)) parts.push(`Purse ${h.purseBefore} → ${h.purseAfter} ${h.coin}`);
  if (h.moved && Number.isFinite(h.actorBefore)) parts.push(`${h.actorName} ${h.actorBefore} → ${h.actorAfter} ${h.coin}`);
  if (h.undone) parts.push('undone');
  const refused = (h.undo ?? []).filter(u => !u.ok).map(u => u.reason).filter(Boolean);
  return `${h.reason ? logLine(h.reason) : ''}${parts.length ? logLine(parts.join(' · ')) : ''}${isGM() && refused.length && !h.undone ? logLine(`Last undo refused: ${refused.at(-1)}`, true) : ''}`;
}
export function logEntryLine(h) {
  if (PURSE_KINDS.includes(h.kind)) return purseLine(h);
  if (h.kind === 'shop-sale' || h.kind === 'bank-exchange' || h.kind === COIN_EXCHANGE) return shopLine(h);
  if (h.kind === 'shop-purchase') return h.moved === false ? `${h.userName}${h.actorName ? ` (${h.actorName})` : ''} asked to buy ${h.itemName}${h.quantity > 1 ? ` ×${h.quantity}` : ''} at ${h.shopName} with the party purse` : shopLine(h);
  if (h.kind === 'purse-convert') return convertLine(h);
  if (h.kind === PURSE_PAY) return payLine(h);
  return String(h.kind ?? '');
}
const historyTone = a => a === 'denied' || a === 'timed-out' ? 'ag-badge--danger' : a === 'accepted' ? 'ag-badge--ok' : a === 'gm' ? 'ag-badge--accent' : '';
const worldClock = t => { if (!Number.isFinite(t)) return ''; const d = Math.floor(t / 86400), r = ((t % 86400) + 86400) % 86400, p = n => String(Math.floor(n)).padStart(2, '0'); return `World day ${d}, ${p(r / 3600)}:${p((r % 3600) / 60)}`; };
function logActions(h) {
  if (!isGM()) return '';
  const named = label => `data-entry="${E(h.id)}" aria-label="${E(`${label}: ${logEntryLine(h)}`)}"`;
  if (h.kind === 'purse-convert') return h.undone ? '' : button('purse-convert-undo', 'Undo', {kind: 'sm', attrs: named('Undo')});
  if (h.kind === PURSE_PAY) return payUndoable(h) ? button('purse-undo', 'Undo', {kind: 'sm', attrs: named('Undo')}) : '';
  return PURSE_KINDS.includes(h.kind) && purseUndoable(h) ? button('purse-undo', 'Undo', {kind: 'sm', attrs: named('Undo')}) : '';
}
export const logRow = h => rowHTML({cls: 'agpf-log-row', lead: leadIcon(h.kind === 'purse-convert' || h.kind === COIN_EXCHANGE || h.kind === 'bank-exchange' ? 'fa-scale-balanced' : h.kind?.startsWith('shop-') ? 'fa-store' : 'fa-sack-dollar'), title: E(logEntryLine(h)),
  meta: `${purseDetail(h)}${logLine(`${new Date(h.realTime).toLocaleString()}${Number.isFinite(h.worldTime) ? ` · ${worldClock(h.worldTime)}` : ''}`)}`,
  end: `<span class="ag-badge ${historyTone(h.approval)}">${E((PURSE_KINDS.includes(h.kind) || h.kind === 'purse-convert' || h.kind === PURSE_PAY) && h.approval === 'gm' ? 'Purse · GM' : (h.kind === 'bank-exchange' || h.kind === COIN_EXCHANGE) ? 'Exchange' : approvalLabel(h))}</span>${logActions(h)}`});
/** The Purse tab: the purse and Deposit / Take / Change coins. One Character picker at the top drives every form. The coin log is in the History tab. */
export function fundBody(app) {
  const stash = fundActor();
  if (!stash) return noPurse();
  const list = takers(), target = list.some(a => a.id === app.takeActorId) ? app.takeActorId : list[0]?.id;
  if (target && app.fund?.actorId !== target) app.fund = {...(app.fund ?? {}), actorId: target};
  const picker = list.length ? `<label class="ag-field ag-field--inline agpf-fund-who">Character<select id="agpf-purse-actor">${list.map(a => option(a.id, a.name, target)).join('')}</select></label>` : '';
  const purse = purseStrip(app, list, target, {move: false, award: true});
  const voteNote = isGM() ? `<p class="ag-field__hint">Coin vote: ${purseVoteRequired() ? 'on' : 'off'} (change it in GM Setup).</p>` : '';
  return `${picker}${purse}${readCoins(stash) ? `<div class="agpf-fund-panel">${fundForm(app, list, target)}</div>` : ''}${voteNote}`;
}
/** No stash yet, so no purse: the GM creates the stash right here; a player is told to ask. */
export const noPurse = () => isGM()
  ? empty('No stash yet', 'The stash is an NPC Actor that holds the party\'s items and coins; its coins are the purse. Create it, then the purse and the Items tab work.', {icon: 'fa-sack-dollar', action: createStashAction()})
  : empty('No party purse yet', 'Your GM has not set up the stash and purse yet.', {icon: 'fa-sack-dollar'});
