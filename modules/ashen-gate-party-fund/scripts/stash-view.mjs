/**
 * The Items tab (and the stash embed for partner modules): search, Take into <character>, Add to stash…, the item table per type
 * with Take / Delete…, and the drop zone. Moved here from the Utilities Party Inventory tab with its markup and wording kept,
 * except that the item stash is called the stash everywhere.
 */
import {escapeHTML as E, coinChipsHTML, approvalLabel} from './core.mjs';
import {stashRow, contentsNote, entryCoin} from './stash-core.mjs';
import {isGM, stashActor, stashEnabled, stashVoteRequired, takers} from './state.mjs';
import {electrumOn} from './electrum.mjs';
import {itemTypeLabel} from './stash.mjs';
import {uuidTipAttrs} from './item-tips.mjs';
import {linkButton} from './ag-html.mjs';
import {button, emptyState, rowHTML, leadIcon} from './ui-parts.mjs';

const option = (id, title, selected) => `<option value="${E(id)}" ${id === selected ? 'selected' : ''}>${E(title)}</option>`;
const empty = (title, text = '', opts) => emptyState(title, text, opts);

/** Table columns, in order (a kit ag-table per item type). The header and every row render exactly these cells. */
export const STASH_COLUMNS = [['icon', 'Picture'], ['item', 'Item'], ['qty', 'Qty'], ['weight', 'Weight'], ['value', 'Value'], ['type', 'Type'], ['action', 'Action']];
const STASH_HEAD_TIPS = {weight: 'Weight per item', value: 'Value per item'};
const STASH_HIDDEN_HEAD = new Set(['icon', 'action']);

/** Why this user sees no stash (an empty state), or null when they may. Shared by the tab and the embed. */
export function stashRefusal() {
  const stash = stashActor();
  if (!stash) return isGM() ? empty('No stash yet', 'Create the NPC Actor that holds the party\'s items and coins.', {icon: 'fa-sack-dollar', action: createStashAction()}) : empty('No stash yet', 'Your GM hasn\'t set up the stash yet.', {icon: 'fa-sack-dollar'});
  if (!isGM() && !stashEnabled()) return empty('The stash is off', 'Your GM has turned the stash off for now.', {icon: 'fa-sack-dollar'});
  return null;
}
export const createStashAction = () => `<div class="ag-empty__actions">${button('create-stash', 'Create Stash', {icon: 'fa-plus'})}</div>`;

/** The item list with its toolbar and drop zone (the Items tab body, and the embed). */
export function stashBody(app) {
  const refused = stashRefusal();
  if (refused) return refused;
  const stash = stashActor();
  const rows = [...stash.items].map(i => stashRow(i, {typeLabel: itemTypeLabel, electrum: electrumOn()}));
  const q = String(app.filter ?? '').trim().toLowerCase(), shown = q ? rows.filter(r => r.name.toLowerCase().includes(q) || r.typeLabel.toLowerCase().includes(q)) : rows;
  const list = takers();
  const target = list.some(a => a.id === app.takeActorId) ? app.takeActorId : list[0]?.id;
  const groups = [...new Set(shown.map(r => r.typeLabel))].sort((a, b) => a.localeCompare(b));
  const num = col => col === 'qty' || col === 'weight' ? ' is-num' : col === 'action' ? ' is-actions' : '';
  const head = `<thead><tr>${STASH_COLUMNS.map(([col, label]) => `<th scope="col" class="agpf-col-${col}${num(col)}"${STASH_HEAD_TIPS[col] ? ` title="${STASH_HEAD_TIPS[col]}"` : ''}>${STASH_HIDDEN_HEAD.has(col) ? `<span class="ag-sr-only">${E(label)}</span>` : E(label)}</th>`).join('')}</tr></thead>`;
  const cell = (col, html) => `<td class="agpf-col-${col}${num(col)}">${html}</td>`;
  const rowHTMLOf = r => `<tr class="agpf-stash-row" draggable="true" data-stash-item="${E(r.id)}" data-uuid="${E(r.uuid ?? '')}">${cell('icon', r.img ? `<img class="agpf-stash-icon" src="${E(r.img)}" alt="">` : '')}${cell('item', `<button type="button" class="agpf-stash-name" data-open-item="${E(r.id)}"${uuidTipAttrs(r.uuid, `Open ${r.name}`)}>${E(r.name)}</button>`)}${cell('qty', E(r.quantity))}${cell('weight', E(r.weight))}${cell('value', coinChipsHTML(r.value))}${cell('type', E(r.typeLabel))}${cell('action', (target ? button('stash-take', 'Take', {kind: 'sm', attrs: `data-item="${E(r.id)}" aria-label="Take ${E(r.name)}"`}) : '') + (isGM() || target ? button('stash-delete', 'Delete…', {kind: 'sm', attrs: `data-item="${E(r.id)}" aria-label="Delete ${E(r.name)}…"`}) : ''))}</tr>`;
  const gid = g => `agpf-stash-g-${E(g.replace(/\W+/g, '-'))}`;
  const table = groups.map(g => { const items = shown.filter(r => r.typeLabel === g); return `<section class="agpf-stash-group"><h3 class="ag-eyebrow" id="${gid(g)}">${E(g)} · ${items.length}</h3><div class="ag-table-wrap"><table class="ag-table agpf-stash-table" aria-labelledby="${gid(g)}">${head}<tbody>${items.map(rowHTMLOf).join('')}</tbody></table></div></section>`; }).join('');
  const count = q ? `${shown.length} of ${rows.length}` : `${rows.length} ${rows.length === 1 ? 'item' : 'items'}`;
  const toolbar = `<div class="ag-toolbar agpf-stash-tools"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agpf-stash-search" placeholder="Search items" value="${E(app.filter ?? '')}" aria-label="Search the stash"></label>${list.length ? `<div class="ag-toolbar__filters"><label class="ag-field ag-field--inline agpf-take-into">Take into<select id="agpf-stash-target">${list.map(a => option(a.id, a.name, target)).join('')}</select></label></div>` : ''}<span class="ag-toolbar__count">${E(count)}</span>${isGM() || list.length ? `<div class="ag-toolbar__end">${button('stash-add', 'Add to stash…', {kind: 'sm', icon: 'fa-plus'})}</div>` : ''}</div>`;
  const note = isGM() ? '' : `<p class="ag-field__hint">Use Add to stash…, or drag an item from your character sheet onto this tab, to stash it. To take one out, use Take or drag its row onto your sheet${stashVoteRequired() ? '; every other connected player must accept' : ''}.</p>`;
  return toolbar + (rows.length ? (table || empty('Nothing matches', 'Clear the search to see every item.')) : empty('No items yet', 'Use Add to stash…, or drag an item from a character sheet onto this tab.', {icon: 'fa-box-open'})) + `<div class="agpf-dropzone"><i class="fa-solid fa-hand-holding" aria-hidden="true"></i> Drop items anywhere on this tab to put them in the stash</div>` + note;
}
/** The GM's line above the list: name, count, On/Off badge (with a link to where it is changed). Players get nothing. */
export function stashBar() {
  const stash = stashActor();
  if (!isGM() || !stash) return '';
  const on = stashEnabled(), count = stash.items.size ?? [...stash.items].length;
  return `<div class="ag-toolbar agpf-stash-bar"><span class="agpf-stash-bar__name"><strong>${E(stash.name)}</strong> · ${E(count)} ${count === 1 ? 'item' : 'items'}</span><span class="ag-badge ${on ? 'ag-badge--ok' : ''}"><i class="fa-solid ${on ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i> ${on ? 'Stash on for players' : 'Stash off for players'}</span>${linkButton('Change in GM Setup', {data: {action: 'goto-tab', tab: 'setup'}})}</div>`;
}
/** The Items tab: the GM's bar (only when there is a stash) and the list. */
export const itemsTab = app => `${stashBar()}${stashBody(app)}`;

/* ---------- Stash history rows (the History tab lists these with the coin log) ---------- */
export const logLine = (text, note = false) => `<span class="agpf-log-line${note ? ' agpf-log-line--note' : ''}">${E(text)}</span>`;
const worldClock = t => { if (!Number.isFinite(t)) return ''; const d = Math.floor(t / 86400), r = ((t % 86400) + 86400) % 86400, p = n => String(Math.floor(n)).padStart(2, '0'); return `World day ${d}, ${p(r / 3600)}:${p((r % 3600) / 60)}`; };
export const whenText = h => `${new Date(h.realTime).toLocaleString()}${Number.isFinite(h.worldTime) ? ` · ${worldClock(h.worldTime)}` : ''}`;
/** A gold award: reason, per-character coins, remainder and the last refused undo. */
function goldDetail(h) {
  if (h.kind !== 'gold-award') return '';
  const c = entryCoin(h), per = (h.recipients ?? []).map(r => `${r.actorName} +${r.added} ${c}${Number.isFinite(r.before) ? ` (${r.before} → ${r.after})` : ''}${r.undone ? ' · undone' : ''}`).join('; ');
  const left = (h.recipients ?? []).some(r => !r.undone);
  const undo = (h.undo ?? []).flatMap(u => u.results.filter(r => !r.ok).map(r => r.reason)).filter(Boolean);
  return `${h.reason ? logLine(h.reason) : ''}${logLine(`${per}${h.remainder ? ` · ${h.remainder} ${c} not handed out` : ''}`)}${isGM() && undo.length && left ? logLine(`Last undo refused: ${undo.slice(-3).join(' ')}`, true) : ''}`;
}
export function stashLine(h) {
  if (h.kind === 'gold-award') { const c = entryCoin(h), names = (h.recipients ?? []).map(r => r.actorName).join(', '); return h.mode === 'split' ? `${h.userName} split ${h.amount} ${c} between ${names}` : `${h.userName} awarded ${h.share} ${c} each to ${names}`; }
  const who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`, qty = h.quantity > 1 ? ` ×${h.quantity}` : '';
  const what = `${h.itemName}${qty}${contentsNote(h.contents)}`;
  if (h.kind === 'delete') return `${who} deleted ${what} from the stash${h.left > 0 ? ` (${h.left} left)` : ''}`;
  return h.kind === 'deposit' ? `${who} put ${what} in the stash` : h.moved ? `${who} took ${what} out of the stash` : `${who} tried to take ${what} out of the stash`;
}
/** The GM's Undo for a row, named after what it undoes. */
function stashActions(h) {
  if (!isGM() || h.kind !== 'gold-award') return '';
  const named = `data-entry="${E(h.id)}" aria-label="${E(`Undo: ${stashLine(h)}`)}"`;
  return (h.recipients ?? []).some(r => !r.undone) ? button('gold-undo', (h.undo ?? []).length ? 'Undo Remaining' : 'Undo', {kind: 'sm', attrs: named}) : '';
}
const tone = a => a === 'denied' || a === 'timed-out' ? 'ag-badge--danger' : a === 'accepted' ? 'ag-badge--ok' : a === 'gm' ? 'ag-badge--accent' : '';
/** One stash history row, a kit row. */
export const stashRowHTML = h => rowHTML({cls: 'agpf-log-row', lead: h.img ? `<img class="ag-row__icon agpf-stash-icon" src="${E(h.img)}" alt="">` : leadIcon(h.kind === 'gold-award' ? 'fa-coins' : 'fa-box'), title: E(stashLine(h)),
  meta: `${goldDetail(h)}${logLine(whenText(h))}`,
  end: `<span class="ag-badge ${tone(h.approval)}">${E(h.kind === 'gold-award' ? (entryCoin(h) === 'gp' ? 'Gold' : 'Coins') : h.kind === 'delete' ? 'Deleted' : approvalLabel(h))}</span>${stashActions(h)}`});
