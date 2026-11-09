/**
 * The History tab: the coin log (purse moves, coin exchanges, shop purchases and sales) and the item history (stash deposits,
 * take-outs, deletes) and gold awards in one list, newest first, with a Show filter (All / Coins / Items). What a user sees is
 * what each source lets them see: the coin log needs the purse to be on for them, the item history needs the stash on.
 */
import {escapeHTML as E, fundLogEntry} from './core.mjs';
import {isGM, fundVisible, stashVisible, fundLog} from './state.mjs';
import {stashHistory} from './stash.mjs';
import {logRow} from './fund.mjs';
import {stashRowHTML} from './stash-view.mjs';
import {button, emptyState, rowsHTML} from './ui-parts.mjs';

export const HISTORY_PAGE = 50;
export const HISTORY_FILTERS = [['all', 'All'], ['coins', 'Coins'], ['items', 'Items']];
/** Can this user see any history at all? */
export const historyVisible = () => fundVisible() || stashVisible();

/** Which list an entry belongs to for the Show filter: gold awards are coins; deposits, take-outs and deletes are items. */
export const entryGroup = (h, source) => (source === 'fund' || h?.kind === 'gold-award' ? 'coins' : 'items');
/**
 * Every entry this user may see, newest first: [{source: 'fund'|'stash', group, h}]. A source this user may not read is left out
 * (not an error); `parts` says which sources were readable.
 */
export function historyEntries() {
  const parts = {coins: false, items: false}, out = [];
  if (fundVisible()) { try { for (const h of fundLog().filter(fundLogEntry)) out.push({source: 'fund', group: 'coins', h}); parts.coins = true; } catch { /* hidden from this user */ } }
  if (stashVisible()) { try { for (const h of stashHistory()) out.push({source: 'stash', group: entryGroup(h, 'stash'), h}); parts.items = true; } catch { /* hidden from this user */ } }
  out.sort((a, b) => (Number(b.h.realTime) || 0) - (Number(a.h.realTime) || 0));
  return {entries: out, parts};
}
const rowOf = e => (e.source === 'fund' ? logRow(e.h) : stashRowHTML(e.h));

export function historyBody(app) {
  const {entries, parts} = historyEntries();
  if (!parts.coins && !parts.items) return emptyState('History is unavailable', 'You can\'t see the history right now.');
  const both = parts.coins && parts.items;
  const filter = both && ['coins', 'items'].includes(app.historyFilter) ? app.historyFilter : 'all';
  const list = filter === 'all' ? entries : entries.filter(e => e.group === filter);
  const shown = list.slice(0, app.historyShown ?? HISTORY_PAGE);
  const seg = both ? `<div class="ag-segmented agpf-history-filter" role="radiogroup" aria-label="Show">${HISTORY_FILTERS.map(([id, label]) => `<button type="button" role="radio" data-history-filter="${id}" aria-checked="${filter === id}">${E(label)}</button>`).join('')}</div>` : '';
  const hasFund = entries.some(e => e.source === 'fund'), hasStash = entries.some(e => e.source === 'stash');
  const clears = isGM() ? `<div class="ag-toolbar__end">${filter !== 'items' && parts.coins ? button('fund-log-clear', 'Clear Coin Log…', {kind: 'danger sm', icon: 'fa-trash', disabled: !hasFund}) : ''}${filter !== 'coins' && parts.items ? button('stash-history-clear', 'Clear Item History…', {kind: 'danger sm', icon: 'fa-trash', disabled: !hasStash}) : ''}</div>` : '';
  const more = list.length > shown.length ? `<div class="agpf-actions">${button('history-more', `Show more (${list.length - shown.length} older)`, {kind: 'ghost'})}</div>` : '';
  const toolbar = `<div class="ag-toolbar agpf-history-tools">${seg}<span class="ag-toolbar__count">${list.length} ${list.length === 1 ? 'entry' : 'entries'}, newest first</span>${clears}</div>`;
  const empty = filter === 'coins' ? emptyState('No coins have moved yet', 'Deposits, takes, exchanges, gold awards and party purse purchases are listed here: who, when and how much.', {icon: 'fa-clock-rotate-left'})
    : filter === 'items' ? emptyState('No items have moved yet', 'Items put in or taken out of the stash are listed here.', {icon: 'fa-clock-rotate-left'})
    : emptyState('Nothing has moved yet', 'Items and coins moved in or out of the stash and purse are listed here.', {icon: 'fa-clock-rotate-left'});
  return toolbar + (list.length ? rowsHTML(shown.map(rowOf)) + more : empty);
}
