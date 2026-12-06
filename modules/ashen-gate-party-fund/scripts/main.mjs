/**
 * Ashen Gate | Party Fund. The party's shared stash and purse in one window: Purse (the coins of the stash character: Deposit / Take /
 * Change coins, the GM's Adjust and Award Gold), Items (the stash: Take, Add to stash…, Delete…, drag and drop) and History (the coin
 * log and the item history together). The purse moved out of Ashen Gate | Utilities in 0.49.0, the stash in Utilities 0.51.0.
 * Independent module: it needs only dnd5e. Merchants (shops that pay from the purse), the Dock, the Character Hub and General
 * Manager are optional and feature-detected. Settings, the stash history and the coin log live under this module's id; what
 * Utilities saved is read, never changed (legacy-import.mjs).
 */
import {ID, VERSION, COINS, coinChoices, escapeHTML as E} from './core.mjs';
import {electrumOn} from './electrum.mjs';
import {isGM, accessFor, fundActor, stashActor, fundEnabled, fundVisible, stashEnabled, stashVoteRequired, purseVoteRequired, fundLog, clearFundLog, queuePurse, logFund} from './state.mjs';
import {fundBody, purseTotals, depositCoins, takeCoins, adjustPurse, payFromPurse, undoPurseEntry, adjustPurseDialog, convertElectrum, undoElectrumConvert, convertElectrumDialog, executePurseDeposit, executePurseTake} from './fund.mjs';
import {exchange, quoteExchange, executeExchange, fundFee, FUND_FEE_MAX, FUND_SLOW, fundRequest, bindExchange} from './party-fund.mjs';
import {onSocket, SOCKET, gmHandlers, pollHandlers, POLL_HANDLER_CODE} from './socket.mjs';
import {mountEmbed, EMBED_MODES, refreshEmbeds} from './embed.mjs';
import {firstLegacyImport, previewLegacyImport, runLegacyImport, hasLegacyData, legacyFundLive} from './legacy-import.mjs';
import {setStashEnabled, setStashVoteRequired, createStash, stashHistory, clearStashHistory, listStashItems, depositItem, withdrawItem, deleteItem, executeDeposit, executeWithdraw, executeDelete,
  runStashAction, takeFocusKeys, stashListDrop, onSheetDrop} from './stash.mjs';
import {awardGold, undoGoldAward, goldDefaults, awardGoldDialog} from './gold.mjs';
import {itemsTab} from './stash-view.mjs';
import {historyBody, historyVisible, HISTORY_PAGE} from './history-view.mjs';
import {installItemTips} from './item-tips.mjs';
import {readDrop} from './ag-item-drop.mjs';
import {helpHtml} from './help.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {confirmDialog, confirmDanger, guardDirty, infoDialog, helpDialog} from './ag-dialogs.mjs';
import {windowSize, bindTablist, bindRadioGroups, bindFolds, uiState} from './ag-html.mjs';
import {button, emptyState, focusKey, restoreFocus, refocusSoon, guardKeys, tip} from './ui-parts.mjs';

// Registers this module's Ashen Gate | Dock entry (the one party button); nothing when the Dock is absent, and nothing while Utilities
// 0.50.x still runs the stash (dormant), so the Dock never shows two party buttons.
adoptDock(() => (legacyFundLive() ? [] : DOCK_ENTRIES));

const {ApplicationV2} = foundry.applications.api;
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };
const permitted = () => isGM() || accessFor();
const notifyResult = p => p.then(msg => { if (msg) ui.notifications?.info(msg); }, error);
let windowInstance = null;
/** Manager's player-safe My Appearance window, or null when Manager (or that API) is absent. */
const appearanceOpener = () => { const m = game.modules.get('ashen-gate-manager'); const open = m?.active ? m.api?.appearance?.openMyAppearance : null; return typeof open === 'function' ? open : null; };

/* ---------- GM Setup ---------- */
const box = (id, on, label, hint, extra = '') => `<div class="agpf-setting"><label class="ag-field ag-field--inline"><input id="${id}" type="checkbox" data-setup-field ${on ? 'checked' : ''}${extra}>${E(label)}</label><p class="ag-field__hint agpf-setting__hint">${E(hint)}</p></div>`;
function setupView() {
  return `<section class="ag-card agpf-card agpf-setup"><h2>GM Setup</h2>${
    box('agpf-access', game.settings.get(ID, 'playerAccessEnabled') === true, 'Player Access', 'Lets players open the Party Fund (from the Dock) and use the parts that are on for them below. Native Actor ownership is not changed.')}
    <h3>Purse</h3>${
    box('agpf-fund-enabled', fundEnabled(), 'Purse on for players', 'Off: players can\'t see the purse or move coins in or out. You can always manage it.')}${
    box('agpf-purse-vote', purseVoteRequired(), 'Party must accept when a player takes coins out', 'On: any other player can deny, and no answer in 60 seconds cancels. Off: players take coins out freely. You are never voted on. Until you save GM Setup it follows the item vote below.')}
    <div class="agpf-setting"><label class="ag-field">Coin exchange fee (%)<input id="agpf-exchange-fee" type="number" min="0" max="${FUND_FEE_MAX}" step="1" inputmode="numeric" data-setup-field value="${E(fundFee())}"></label><p class="ag-field__hint agpf-setting__hint">Purse → Change coins. 0 (the default) means no fee; up to ${FUND_FEE_MAX} %, taken in the coin given, rounded up.</p></div>
    <h3>Stash</h3>${
    box('agpf-stash-enabled', stashEnabled(), 'Stash on for players', 'Off: players can\'t see the stash or move items in or out. You can always manage it.')}${
    box('agpf-stash-vote', stashVoteRequired(), 'Party must accept when a player takes an item out', 'On: any other player can deny, and no answer in 60 seconds cancels. Off: players take items out freely. You are never voted on. Every move is recorded in History either way.')}
    <h3>Coins</h3>${
    box('agpf-electrum', electrumOn(), 'Use electrum', 'Off: electrum (ep) is left out of the purse, Award Gold and every coin choice and display. If the purse still holds electrum it stays visible (dimmed) until you convert it to silver or gold; nothing is converted without you confirming. Ashen Gate | Merchants and the Character Hub follow this switch. Character sheets are not changed.')}</section>`;
}
function legacySection() {
  if (!isGM() || !hasLegacyData()) return '';
  return `<section class="ag-section agpf-legacy" aria-label="Utilities data"><div class="ag-section__head"><h3 class="ag-section__title">Utilities data</h3></div><p class="ag-field__hint">The purse and the stash used to be part of Utilities. This copies what Utilities saved (its settings, the coin log and the stash history) into the Party Fund again, adding only what is missing. Utilities' data and the stash character are not changed.</p>${button('fund-legacy-import', 'Copy from Utilities…', {kind: 'sm', ic: 'fa-clone'})}</section>`;
}
const footerHTML = app => app.tab === 'setup' && isGM()
  ? `<footer class="ag-footer agpf-footer">${button('setup-cancel', 'Cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status" data-setup-status>${E(app.setupStatus ?? '')}</span>${button('save-access', 'Save Changes', {kind: 'primary'})}</footer>` : '';
/**
 * The tabs this user gets: Purse, Items, History, then GM Setup (GM only, last). The same tabs every time for a role: a part that is off for
 * players shows an empty state in its tab instead of the tab vanishing mid-session.
 */
export const windowTabs = () => [['purse', 'Purse', 'fa-sack-dollar'], ['items', 'Items', 'fa-boxes-stacked'], ['history', 'History', 'fa-clock-rotate-left'], ...(isGM() ? [['setup', 'GM Setup', 'fa-gears', true]] : [])];
const purseBody = app => (fundVisible() ? `${fundBody(app)}${legacySection()}` : emptyState('The purse is off', 'Your GM has turned the Party Fund purse off for now.', {icon: 'fa-sack-dollar'}));
const historyTab = app => (historyVisible() ? historyBody(app) : emptyState('History is off', 'Your GM has turned the purse and the stash off for now.', {icon: 'fa-clock-rotate-left'}));

class PartyFundApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {id: `${ID}-window`, classes: ['ag-app', 'ag-party-fund', 'agpf-window'], window: {title: 'Ashen Gate | Party Fund', resizable: true, minimizable: true}, position: {width: 760, height: 640}};
  constructor(options = {}) {
    super({...options, position: {...windowSize(PartyFundApp.DEFAULT_OPTIONS.position), ...options.position}});
    this.setupStatus = ''; this.tab = 'purse'; this.takeActorId = ''; this.fundAction = 'deposit'; this.purseCoin = 'gp'; this.purseAmount = ''; this.fund = {};
    this.filter = ''; this.historyFilter = 'all'; this.historyShown = HISTORY_PAGE;
    this.setupGuard = guardDirty({status: () => this.element?.querySelector?.('[data-setup-status]'), onChange: d => { this.setupStatus = d ? 'Unsaved changes' : ''; }});
    this.ui = uiState(ID);
  }
  async _renderHTML() {
    if (!permitted()) throw Error('Party Fund is hidden for players.');
    const tabs = windowTabs();
    if (this.tab === 'fund') this.tab = 'purse'; // the one tab of 0.2.x
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0]?.[0] ?? '';
    const body = this.tab === 'purse' ? purseBody(this) : this.tab === 'items' ? itemsTab(this) : this.tab === 'history' ? historyTab(this) : this.tab === 'setup' && isGM() ? setupView() : emptyState('Nothing to show here');
    const version = game.modules.get(ID)?.version ?? VERSION;
    const appearance = appearanceOpener() ? `<button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-open-appearance ${tip('Choose your Ashen Gate appearance')}><i class="fa-solid fa-palette" aria-hidden="true"></i> Appearance</button>` : '';
    const tabBar = tabs.map(([id, label, icon, gm]) => `<button type="button" role="tab" id="agpf-tab-${id}" data-tab="${id}" aria-controls="agpf-main-panel" aria-selected="${this.tab === id}" tabindex="${this.tab === id ? 0 : -1}" class="${[this.tab === id ? 'active' : '', gm ? 'ag-tab--gm' : ''].filter(Boolean).join(' ')}"><i class="fa-solid ${icon}" aria-hidden="true"></i>${E(label)}</button>`).join('');
    return `<div class="agpf-root"><header class="ag-header agpf-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Party Fund</h1></div><div class="ag-header__meta">${appearance}<span class="ag-version">v${E(version)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div></header><nav class="ag-tabs ag-tabs--scroll agpf-tabs" role="tablist" aria-label="Party Fund sections">${tabBar}</nav><main class="agpf-main" id="agpf-main-panel" role="tabpanel" aria-labelledby="agpf-tab-${this.tab}">${body}</main>${footerHTML(this)}</div>`;
  }
  _replaceHTML(html, content) {
    // Focus and the scroll position survive a re-render.
    const active = globalThis.document?.activeElement, key = active && content.contains?.(active) ? focusKey(active) : null, scroll = content.querySelector?.('.agpf-main')?.scrollTop ?? 0;
    content.innerHTML = html; guardKeys(content); this.bind(content);
    const main = content.querySelector?.('.agpf-main'); if (main && scroll) main.scrollTop = scroll;
    restoreFocus(content, key);
  }
  /** A top tab switch: asks first when GM Setup has unsaved edits (they would be lost). */
  async selectTab(tab) { if (tab === this.tab) return; if (this.tab === 'setup' && !(await this.setupGuard.confirm())) return; this.tab = tab; this.setupStatus = ''; await this.render(); }
  async close(options) { if (!options?.force && !(await this.setupGuard.confirm())) return this; return super.close(options); }
  bind(root) {
    const nav = root.querySelector('.agpf-tabs');
    if (nav) { bindTablist(nav); for (const el of nav.querySelectorAll('[data-tab]')) el.addEventListener('click', () => { this.selectTab(el.dataset.tab).catch(error); }); }
    for (const g of root.querySelectorAll('[role="radiogroup"]')) bindRadioGroups(g);
    bindFolds(root, this.ui);
    for (const el of root.querySelectorAll('[data-fund-action]')) el.addEventListener('click', () => { this.fundAction = el.dataset.fundAction; this.render().catch(error); });
    for (const el of root.querySelectorAll('[data-history-filter]')) el.addEventListener('click', () => { this.historyFilter = el.dataset.historyFilter; this.historyShown = HISTORY_PAGE; this.render().catch(error); });
    root.querySelector('#agpf-purse-actor')?.addEventListener('change', e => { this.takeActorId = e.target.value; this.render().catch(error); });
    root.querySelector('#agpf-purse-coin')?.addEventListener('change', e => { this.purseCoin = e.target.value; this.render().catch(error); });
    root.querySelector('#agpf-purse-amount')?.addEventListener('input', e => { this.purseAmount = e.target.value; });
    bindExchange(this, root);
    this.bindStash(root);
    root.querySelector('[data-open-appearance]')?.addEventListener('click', () => { const open = appearanceOpener(); if (!open) return ui.notifications?.warn('General Manager is not active, so there are no appearance settings to open.'); Promise.resolve(open()).catch(error); });
    if (this.tab === 'setup' && isGM()) this.setupGuard?.watch(root.querySelector('.agpf-setup'));
    for (const b of root.querySelectorAll('[data-action]')) b.addEventListener('click', () => this.handle(b.dataset.action, b, root).catch(error));
  }
  /** The Items tab: search, Take into, sheet links, row drag-out, and drop-in over the whole tab. */
  bindStash(root) {
    root.querySelector('#agpf-stash-search')?.addEventListener('input', e => {
      this.filter = e.target.value; const at = e.target.selectionStart;
      this.render().then(() => { const q = this.element?.querySelector?.('#agpf-stash-search'); if (q) { q.focus(); q.setSelectionRange?.(at, at); } }).catch(error);
    });
    root.querySelector('#agpf-stash-target')?.addEventListener('change', e => { this.takeActorId = e.target.value; });
    for (const b of root.querySelectorAll('[data-open-item]')) b.addEventListener('click', () => { const item = stashActor()?.items.get(b.dataset.openItem); if (!item?.sheet) return error(Error('That item could not be opened.')); item.sheet.render(true); });
    for (const row of root.querySelectorAll('[data-stash-item]')) row.addEventListener('dragstart', ev => { ev.dataTransfer?.setData('text/plain', JSON.stringify({type: 'Item', uuid: row.dataset.uuid})); });
    const zone = root.querySelector('.agpf-main');
    if (this.tab !== 'items' || !zone || !root.querySelector('.agpf-dropzone')) return;
    zone.addEventListener('dragover', ev => { ev.preventDefault(); zone.classList.add('agpf-drop-over'); });
    zone.addEventListener('dragleave', ev => { if (!zone.contains(ev.relatedTarget)) zone.classList.remove('agpf-drop-over'); });
    zone.addEventListener('drop', ev => { ev.preventDefault(); zone.classList.remove('agpf-drop-over'); stashListDrop(readDrop(ev)).catch(error); });
  }
  /** Every [data-action] button. When the action is done (a dialog confirmed or cancelled, the view re-rendered), focus goes back to the button. */
  async handle(action, b, root) {
    if (b.disabled) return; b.disabled = true; const keys = action === 'stash-take' || action === 'stash-delete' ? takeFocusKeys(b, focusKey) : [focusKey(b)];
    try {
      if (action === 'help') { await helpDialog('Party Fund Help', helpHtml({gm: isGM()}), {root, start: ['<strong>Purse</strong>: pick a character, then <strong>Deposit</strong> or <strong>Take</strong> coins.', '<strong>Items</strong>: drop an item to stash it; <strong>Take into</strong> gives it to a character.', '<strong>History</strong> lists every coin and item move.']}); return; }
      if (action === 'goto-tab') { await this.selectTab(b.dataset.tab); return; }
      if (action === 'purse-deposit' || action === 'purse-take') {
        const args = {actorId: root.querySelector('#agpf-purse-actor')?.value, coin: root.querySelector('#agpf-purse-coin')?.value, amount: Number(root.querySelector('#agpf-purse-amount')?.value)};
        await notifyResult((action === 'purse-deposit' ? depositCoins : takeCoins)(args)); return;
      }
      if (action === 'fund-exchange') {
        try { const msg = await exchange(fundRequest(this)); ui.notifications?.info(msg); this.fund = {...(this.fund ?? {}), receive: ''}; }
        catch (e) { const m = e?.message ?? String(e); ui.notifications?.[m === FUND_SLOW ? 'warn' : 'error'](m); }
        await this.render(); return;
      }
      if (action === 'purse-adjust') { if (await adjustPurseDialog()) await this.render(); return; }
      if (await runStashAction(this, action, b, root)) return;
      if (action === 'stash-history-clear') {
        if (!isGM()) throw Error('GM only.');
        if (!await confirmDanger('Clear the whole item history? It lists the items moved in and out of the stash and the gold awards; Undo is no longer possible for the cleared gold awards. This cannot be undone.', {title: 'Clear item history?', yes: 'Clear Item History'})) return;
        await clearStashHistory(); this.historyShown = HISTORY_PAGE; ui.notifications?.info('Item history cleared.'); await this.render(); return;
      }
      if (action === 'history-more') { this.historyShown += HISTORY_PAGE; await this.render(); return; }
      if (action === 'gold-award') { if (await awardGoldDialog()) await this.render(); return; }
      if (action === 'gold-undo') {
        if (!isGM()) throw Error('GM only.');
        if (!await confirmDanger('Take this gold back from every character who still has it? Anyone who has already spent it keeps it, and you will be told who.', {title: 'Undo gold award?', yes: 'Undo award'})) return;
        const res = await undoGoldAward(b.dataset.entry), ok = res.filter(r => r.ok), no = res.filter(r => !r.ok);
        const msg = `${ok.length ? `Took back ${ok.map(r => `${r.removed} ${r.coin ?? 'gp'} from ${r.actorName}`).join(', ')}.` : 'Nothing was taken back.'}${no.length ? ` Not undone: ${no.map(r => r.reason).join(' ')}` : ''}`;
        (no.length ? ui.notifications?.warn : ui.notifications?.info)?.call(ui.notifications, msg); await this.render(); return;
      }
      if (action === 'purse-convert') { if (await convertElectrumDialog()) await this.render(); return; }
      if (action === 'purse-convert-undo') {
        if (!isGM()) throw Error('GM only.');
        if (!await confirmDanger('Undo this electrum conversion? The electrum goes back into the purse and the silver/gold it added comes out, only if the purse still holds that silver/gold.', {title: 'Undo this conversion?', yes: 'Undo conversion'})) return;
        const r = await undoElectrumConvert(b.dataset.entry);
        (r.ok ? ui.notifications?.info : ui.notifications?.warn)?.call(ui.notifications, r.ok ? 'Conversion undone.' : `Not undone: ${r.reason}`); await this.render(); return;
      }
      if (action === 'purse-undo') {
        if (!isGM()) throw Error('GM only.');
        if (!await confirmDanger('Undo this purse change? A take is undone only if the character still holds the coins; nothing goes below 0.', {title: 'Undo purse change?', yes: 'Undo change'})) return;
        const r = await undoPurseEntry(b.dataset.entry);
        (r.ok ? ui.notifications?.info : ui.notifications?.warn)?.call(ui.notifications, r.ok ? 'Purse change undone.' : `Not undone: ${r.reason}`); await this.render(); return;
      }
      if (action === 'fund-log-clear') {
        if (!isGM()) throw Error('GM only.');
        if (!await confirmDanger('Clear the whole coin log? The coins in the purse are not changed, but Undo is no longer possible for the cleared entries.', {title: 'Clear the coin log?', yes: 'Clear Coin Log'})) return;
        await clearFundLog(); await this.render(); return;
      }
      if (action === 'fund-legacy-import') {
        if (!isGM()) throw Error('GM only.');
        const p = previewLegacyImport();
        if (p.nothing) { ui.notifications?.info('Everything from Utilities is already here.'); return; }
        if (!await confirmDialog(`Copy from Utilities: ${p.summary}. Utilities' data is not changed and nothing here is overwritten.`, {title: 'Copy from Utilities?', yes: 'Copy'})) return;
        const done = await runLegacyImport(); ui.notifications?.info(`Copied ${done.summary}.`); await this.render(); return;
      }
      if (action === 'setup-cancel') { if (!isGM()) throw Error('GM only.'); this.setupGuard?.markClean(); this.setupStatus = ''; await this.render(); return; }
      if (action === 'save-access') { if (!isGM()) throw Error('GM only.'); await saveSetup(root); this.setupGuard?.markClean(); this.setupStatus = 'Saved'; await this.render(); return; }
    } finally { b.disabled = false; refocusSoon(root, keys); }
  }
}
async function saveSetup(root) {
  const fee = (el => el ? Number(el.value === '' ? 0 : el.value) : null)(root.querySelector('#agpf-exchange-fee'));
  if (fee !== null && (!Number.isInteger(fee) || fee < 0 || fee > FUND_FEE_MAX)) throw Error(`The exchange fee must be a whole number from 0 to ${FUND_FEE_MAX}. Nothing was saved.`);
  const val = id => root.querySelector(id)?.checked;
  await game.settings.set(ID, 'playerAccessEnabled', Boolean(val('#agpf-access')));
  const fundBox = root.querySelector('#agpf-fund-enabled');
  if (fundBox && fundBox.checked !== fundEnabled()) await setFundEnabled(fundBox.checked);
  const voteBox = root.querySelector('#agpf-purse-vote');
  if (voteBox) await setPurseVoteRequired(voteBox.checked);
  const stashBox = root.querySelector('#agpf-stash-enabled');
  if (stashBox && stashBox.checked !== stashEnabled()) await setStashEnabled(stashBox.checked);
  const itemVoteBox = root.querySelector('#agpf-stash-vote');
  if (itemVoteBox && itemVoteBox.checked !== stashVoteRequired()) await setStashVoteRequired(itemVoteBox.checked);
  const epBox = root.querySelector('#agpf-electrum');
  if (epBox && !epBox.disabled && epBox.checked !== electrumOn()) await setElectrumEnabled(epBox.checked);
  if (fee !== null && fee !== fundFee()) await game.settings.set(ID, 'exchangeFeePercent', fee);
}
const gmBool = async (key, on) => { if (!isGM()) throw Error('GM only.'); if (typeof on !== 'boolean') throw TypeError('Boolean required.'); await game.settings.set(ID, key, on); };
const setFundEnabled = on => gmBool('fundEnabled', on);
const setPurseVoteRequired = async on => { if (!isGM()) throw Error('GM only.'); await game.settings.set(ID, 'purseVoteRequired', on ? 'on' : 'off'); };
const setElectrumEnabled = on => gmBool('electrumEnabled', on);

function refreshWindows() {
  if (!permitted() && !isGM()) { refreshEmbeds(); if (windowInstance?.rendered) windowInstance.close({force: true}).catch(error); }
  else if (windowInstance?.rendered) windowInstance.render().catch(error);
  refreshEmbeds();
}
/** An item or the stash Actor changed: redraw the embeds and, on the Items tab, the window. */
function rerenderStash(doc) {
  const stash = stashActor(), mine = !doc || doc.parent?.id === stash?.id || doc.id === stash?.id;
  if (!mine) return;
  refreshEmbeds();
  if (windowInstance?.rendered && windowInstance.tab === 'items') windowInstance.render().catch(error);
}
async function open() { if (!permitted()) throw Error('Party Fund access is hidden by the GM.'); if (!windowInstance || !windowInstance.rendered) windowInstance = new PartyFundApp(); await windowInstance.render({force: true}); return windowInstance; }
/** The stash lives in the Items tab. */
async function openStash() {
  if (!permitted()) throw Error('Party Fund access is hidden by the GM.');
  if (!isGM() && !stashEnabled()) throw Error('The GM has turned the stash off.');
  if (!stashActor()) throw Error(isGM() ? 'Create the stash first.' : 'There is no stash yet.');
  if (!windowInstance || !windowInstance.rendered) windowInstance = new PartyFundApp();
  windowInstance.tab = 'items'; await windowInstance.render({force: true}); return windowInstance;
}

Hooks.once('init', () => {
  // config:false, so the Party Fund never appears in Foundry's Configure Settings list; GM Setup is the editor.
  const reg = (key, name, type, def, extra = {}) => game.settings.register(ID, key, {name: `Party Fund: ${name}`, scope: 'world', config: false, type, default: def, onChange: refreshWindows, ...extra});
  reg('playerAccessEnabled', 'Player Access', Boolean, false);
  reg('fundEnabled', 'Purse for Players', Boolean, false);
  reg('stashEnabled', 'Stash for Players', Boolean, false);
  // Item take-out vote. Absent/true = vote; false = players take items out freely.
  reg('stashVoteRequired', 'Stash Take-Out Vote', Boolean, true);
  // Coin take-out vote: '' = never saved (follows the stash item vote); 'on'/'off' once saved.
  reg('purseVoteRequired', 'Party Purse Take-Out Vote', String, '');
  reg('exchangeFeePercent', 'Coin Exchange Fee', Number, 0);
  reg('electrumEnabled', 'Use Electrum', Boolean, false, {onChange: on => { refreshWindows(); Hooks.callAll?.(`${ID}.electrumChanged`, on === true); }});
  reg('fundLog', 'Fund Log', Array, []);
  // Item moves and gold awards (the History tab lists them with the fund log).
  reg('stashHistory', 'Stash History', Array, []);
  reg('legacyImport', 'Copied From Utilities', Object, {});
  reg('stashAdoption', 'Stash Adopted From Utilities', Object, {});
});

Hooks.once('ready', () => {
  const m = game.modules.get(ID);
  if (legacyFundLive()) {
    // Utilities (0.50.x or earlier) still runs the stash. Two would move every item twice, so this module waits.
    m.api = {version: VERSION, contract: 'ag-party-fund/0.1', waiting: true}; // no open(): this module is waiting, so nothing should launch it
    if (isGM()) ui.notifications?.warn('Ashen Gate | Party Fund is waiting: update Ashen Gate | Utilities to 0.51.0 or later, which hands the stash to this module.', {permanent: true});
    console.warn(`[${ID}] Utilities still runs the stash; this module is inactive until Utilities is updated.`);
    return;
  }
  // The pieces other modules read. Players get only what the Party Fund gate lets them.
  m.api = {
    version: VERSION, contract: 'ag-party-fund/0.1', open,
    playerAccess: {contract: 'ag-player-access/1', getState: () => ({contract: 'ag-player-access/1', moduleId: ID, audience: 'player', playerAccessEnabled: game.settings.get(ID, 'playerAccessEnabled'), configurable: true}),
      setEnabled: async enabled => { if (!isGM()) throw Error('GM only.'); if (typeof enabled !== 'boolean') throw TypeError('Boolean required.'); await game.settings.set(ID, 'playerAccessEnabled', enabled); return m.api.playerAccess.getState(); }},
    purse: {
      contract: 'ag-party-fund-purse/1', coins: COINS, exchange, quoteExchange: req => structuredClone(quoteExchange(req)), exchangeFee: fundFee,
      isEnabled: fundEnabled, setEnabled: setFundEnabled, isVoteRequired: purseVoteRequired, setVoteRequired: async on => { if (typeof on !== 'boolean') throw TypeError('Boolean required.'); return setPurseVoteRequired(on); },
      totals: purseTotals, deposit: depositCoins, take: takeCoins, adjust: adjustPurse, pay: payFromPurse, undo: undoPurseEntry, openAdjust: adjustPurseDialog,
      convertElectrum, undoConvert: undoElectrumConvert, openConvert: convertElectrumDialog, log: () => structuredClone(fundLog()),
      /** What Ashen Gate | Merchants uses to let a shop pay from, or pay into, the purse. The caller applies the requesting user's own gate. */
      trade: {
        contract: 'ag-party-fund-trade/1',
        actor: () => (isGM() || (accessFor() && fundEnabled()) ? fundActor() : null),
        isEnabled: fundEnabled, isVoteRequired: purseVoteRequired, queue: queuePurse,
        /** Whether coins show electrum: this module's switch. Merchants follows it. */
        electrumEnabled: () => electrumOn() === true,
        log: entry => { if (!isGM()) return Promise.reject(Error('GM only.')); return logFund(entry); }
      }
    },
    /** The stash (the items of the stash character). Same gates as the Items tab: the GM always; players need Player Access and the stash on. */
    stash: {contract: 'ag-party-fund-stash/1', isEnabled: stashEnabled, setEnabled: setStashEnabled, isVoteRequired: stashVoteRequired, setVoteRequired: setStashVoteRequired,
      history: stashHistory, clearHistory: clearStashHistory, open: openStash, create: createStash, deposit: depositItem, withdraw: withdrawItem, deleteItem, listItems: listStashItems},
    currency: {contract: 'ag-party-fund-currency/1', electrumEnabled: electrumOn, setElectrumEnabled, coins: () => coinChoices(electrumOn()), hook: `${ID}.electrumChanged`},
    gold: {contract: 'ag-party-fund-gold/1', award: awardGold, undo: undoGoldAward, defaultRecipients: () => { if (!isGM()) throw Error('GM only.'); return goldDefaults(); }, openDialog: awardGoldDialog},
    embed: {contract: 'ag-party-fund-embed/1', modes: [...EMBED_MODES], mount: mountEmbed},
    legacy: {contract: 'ag-party-fund-legacy/1', preview: () => { if (!isGM()) throw Error('GM only.'); return previewLegacyImport(); }, run: () => runLegacyImport()}
  };
  for (const [type, fn] of Object.entries({
    'purse-deposit': async (msg, user) => executePurseDeposit({actorId: String(msg.actorId ?? ''), coin: String(msg.coin ?? ''), amount: msg.amount}, user),
    'purse-take': async (msg, user) => executePurseTake({actorId: String(msg.actorId ?? ''), coin: String(msg.coin ?? ''), amount: msg.amount}, user),
    'fund-exchange': async (msg, user) => executeExchange(msg, user),
    'stash-deposit': async (msg, user) => executeDeposit(String(msg.itemUuid ?? ''), user),
    'stash-withdraw': async (msg, user) => executeWithdraw(String(msg.itemId ?? ''), String(msg.actorId ?? ''), user),
    'stash-delete': async (msg, user) => executeDelete(String(msg.itemId ?? ''), msg.quantity, user)
  })) gmHandlers[type] = fn;
  Object.assign(pollHandlers, POLL_HANDLER_CODE);
  game.socket?.on?.(SOCKET, (msg, senderId) => { void onSocket(msg, senderId).catch(error); });
  Hooks.on('updateUser', refreshWindows);
  Hooks.on('updateActor', doc => { if (doc?.id === fundActor()?.id) refreshWindows(); });
  // 0.3.0: the stash. A bulk write (options.agBulk) wakes nothing; one refresh follows ashenGate.bulkFinished.
  const isBulk = (...a) => a.some(x => x && typeof x === 'object' && x.agBulk === true);
  for (const ev of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(ev, (doc, ...rest) => { if (isBulk(...rest)) return; rerenderStash(doc); });
  Hooks.on('ashenGate.bulkFinished', () => { rerenderStash(null); });
  Hooks.on('dropActorSheetData', onSheetDrop);
  installItemTips();
  // The first time only: adopt what Utilities saved (the stash's and the purse's settings and histories). One GM writes. Later copies are the GM's choice.
  if (isGM() && [...game.users].filter(u => u.active && u.isGM).sort((a, b) => a.id.localeCompare(b.id))[0]?.id === game.user.id) {
    void firstLegacyImport().then(r => { if (r && !r.nothing) ui.notifications?.info(`Party Fund: copied ${r.summary} from Utilities.`); }).catch(e => console.warn(`[${ID}] Could not copy from Utilities: ${e?.message ?? e}`));
  }
  console.info(`${ID} ${VERSION} initialized.`);
});
