/* ---- 0.42.0 Action history: the last 25 actions of the Combat Rolls panel, kept per user, shown in a small read-only window. ----
   Storage is a client setting (this browser, this user). A non-GM client also sends each finished summary to the GM client(s) only, over the module socket
   with `recipients` set to the GM user ids, and the GM client keeps it only when its own "Show everyone's rolls to me" switch is on (default off). Everything a
   client receives goes through `acceptRemote`, which re-sanitises it; a summary never carries an AC or GM data (see action-history-core.mjs). Fail-soft: a
   history error never stops a roll. */
import {ID, escapeHTML as E} from './constants.mjs';
import {button, tip, focusKey, restoreFocus, guardKeys} from './ui-parts.mjs';
import {confirmDialog} from './ag-dialogs.mjs';
import {reopenInfo, reopenLast, onReopenChange} from './closed-roll.mjs';
import {HISTORY_SETTING, HISTORY_SHOW_ALL, HISTORY_MAX, parseStored, pushEntry, toPublic, acceptRemote, visibleEntries, listHTML} from './action-history-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
let cache = null, publisher = null, win = null, warned = false, tick = null;
const listeners = new Set();
const warn = (msg, e) => { if (warned) return; warned = true; try { console.warn(`[${ID}] ${msg}`, e ?? ''); } catch { /* no console */ } };
export function resetHistoryForTests() { cache = null; publisher = null; win = null; warned = false; listeners.clear(); clearInterval(tick); tick = null; }

export function registerHistorySettings() {
  game.settings.register(ID, HISTORY_SETTING, {name: 'Combat Rolls: Combat Rolls history', scope: 'client', config: false, type: Array, default: [], onChange: () => { cache = null; changed(); }});
  game.settings.register(ID, HISTORY_SHOW_ALL, {name: 'Combat Rolls: Show everyone\'s rolls in the history (GM)', scope: 'client', config: false, type: Boolean, default: false, onChange: () => changed()});
}
/** main.mjs hands in how to reach the GM clients: (summary) => void. Without it nothing is ever sent. */
export const setHistoryPublisher = fn => { publisher = typeof fn === 'function' ? fn : null; };
export const showAllEnabled = () => safe(() => game.user?.isGM === true && game.settings.get(ID, HISTORY_SHOW_ALL) === true, false);

/** The stored list (malformed data gives an empty list). The in-memory copy is authoritative so two quick updates never overwrite each other. */
export function allEntries() {
  if (!cache) cache = safe(() => parseStored(game.settings.get(ID, HISTORY_SETTING)), []);
  return cache;
}
/** What this user may see, newest first. */
export const entries = () => visibleEntries(allEntries(), {userId: game.user?.id, showAll: showAllEnabled()});
const persist = () => { try { Promise.resolve(game.settings.set(ID, HISTORY_SETTING, cache)).catch(e => warn('The history could not be saved.', e)); } catch (e) { warn('The history could not be saved.', e); } };
export function subscribeHistory(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function changed() { for (const fn of listeners) safe(fn, null); }

/** Records (or updates, by id) one action of this user. Never throws. */
export function recordAction(entry) {
  try {
    const e = {...entry, by: game.user?.id ?? '', byName: game.user?.name ?? ''};
    const next = pushEntry(allEntries(), e, HISTORY_MAX);
    if (next === cache) return false;
    cache = next; persist(); changed();
    if (game.user?.isGM !== true && publisher) {
      const gms = safe(() => [...game.users].filter(u => u.isGM && u.active).map(u => u.id), []);
      const summary = toPublic(e);
      if (gms.length && summary) safe(() => publisher(summary, gms), null);
    }
    return true;
  } catch (err) { warn('The history could not record this action.', err); return false; }
}
/** GM side of the socket: a player's finished summary. Kept only with the switch on. Returns true when it was kept. */
export function receiveRemote(msg, senderId) {
  try {
    const sender = typeof senderId === 'string' ? game.users?.get?.(senderId) : null;
    const e = acceptRemote({payload: msg?.entry, sender: sender ? {id: sender.id, name: sender.name, isGM: sender.isGM === true} : null, self: game.user, isGM: game.user?.isGM === true, enabled: showAllEnabled()});
    if (!e) return false;
    cache = pushEntry(allEntries(), e, HISTORY_MAX); persist(); changed();
    return true;
  } catch (err) { warn('A roll sent to the GM could not be added to the history.', err); return false; }
}
export async function clearHistory() { cache = []; persist(); changed(); }

/* ---------- the window ---------- */
let HistoryClass = null;
function historyClass() {
  if (HistoryClass) return HistoryClass;
  const {ApplicationV2} = foundry.applications.api;
  HistoryClass = class ActionHistory extends ApplicationV2 {
    static DEFAULT_OPTIONS = {id: 'ashen-gate-utilities-history', classes: ['ag-app', 'agh-app'], tag: 'div', window: {title: 'Combat Rolls History', resizable: true, minimizable: true, controls: [{action: 'aghReopen', icon: 'fa-solid fa-rotate-left', label: 'Reopen last roll', visible: () => reopenInfo().available}]}, position: {width: 380, height: 520}, actions: {aghReopen: () => reopenLast()}};
    async _renderHTML() { return historyHTML(); }
    _replaceHTML(html, content) {
      const active = globalThis.document?.activeElement;
      const key = active && content.contains?.(active) ? focusKey(active) : null;
      const body = content.querySelector?.('.agh-scroll'), top = body ? body.scrollTop : 0;
      content.innerHTML = html;
      guardKeys(content); bindHistory(content);
      const next = content.querySelector?.('.agh-scroll'); if (next && top) next.scrollTop = top;
      if (key) restoreFocus(content, key);
    }
    _onClose(options) { super._onClose?.(options); if (win === this) win = null; clearInterval(tick); tick = null; this._unsub?.(); this._unsubReopen?.(); }
  };
  return HistoryClass;
}
export function historyHTML(now = Date.now()) {
  const list = entries(), all = showAllEnabled();
  const re = reopenInfo();
  const bar = `<div class="agh-bar">${button('agh-reopen', 'Reopen last roll', {kind: 'sm', ic: 'fa-rotate-left', disabled: !re.available, attrs: tip(re.available ? 'Bring back the roll you closed last' : 'No closed roll to bring back')})}<span class="ag-field__hint" role="status">${E(re.available ? re.label : 'Nothing closed to reopen.')}</span></div>`;
  return `<div class="agh">${bar}<div class="agh-scroll" tabindex="-1">${listHTML(list, {now, showWho: all})}</div>`
    + `<footer class="ag-footer">${button('agh-clear', 'Clear history', {kind: 'danger', disabled: !list.length, attrs: `${tip('Delete every action in this list')}`})}<span class="ag-footer__status">${list.length} of ${HISTORY_MAX} kept${all ? ', including other players' : ''}</span>${button('agh-close', 'Close', {kind: 'primary'})}</footer></div>`;
}
function bindHistory(content) {
  for (const b of content.querySelectorAll?.('[data-action]') ?? []) b.addEventListener('click', async () => {
    const a = b.dataset.action;
    if (a === 'agh-close') win?.close?.();
    else if (a === 'agh-reopen') await reopenLast();
    else if (a === 'agh-clear') {
      const ok = await confirmDialog('Delete every action from this history? It cannot be undone.', {title: 'Clear history?', yes: 'Clear history', danger: true});
      if (ok) await clearHistory();
    }
  });
}
/** Opens (or brings forward) the history window. Fail-soft. */
export async function openHistory() {
  try {
    const Cls = historyClass();
    if (!win || win._destroyed) {
      win = new Cls();
      win._unsub = subscribeHistory(() => { if (win?.rendered) win.render().catch?.(() => {}); });
      win._unsubReopen = onReopenChange(() => { if (win?.rendered) win.render().catch?.(() => {}); });
      clearInterval(tick);
      tick = setInterval(() => { if (win?.rendered) win.render().catch?.(() => {}); }, 60000); tick?.unref?.();
    }
    await win.render({force: true});
    return win;
  } catch (e) { warn('The history window could not open.', e); return null; }
}
