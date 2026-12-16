/**
 * Ashen Gate | Merchants. Shops and merchant lists, merchant tokens, buying and selling, the GM's shop log and the
 * shop importer, moved out of Ashen Gate | Utilities. Independent module: it needs only dnd5e. The Party Fund (a shop paying from, or
 * into, the party purse), Locations, General Manager, the Dock and the Character Hub are optional and feature-detected. Settings and
 * shop records live under this module's id; what Utilities saved is read, never changed (legacy-import.mjs).
 */
import {ID, VERSION, LEGACY_ID, escapeHTML as E} from './core.mjs';
import {electrumOn, electrumFollows} from './electrum.mjs';
import {shopsApi, shopsView, shopsFooter, bindShops, handleShops, shopHooks, shopsDirty, editShopIn} from './shops.mjs';
import {configureTrade, tradeApi, tradeHooks, playerShopsView, bindPlayerShops, accessFor, shopsVisible, shopsOn, shopVoteRequired, refreshShopWindows, executeBuy, syncPlayerView, handleTrade, tradeSocketHandlers} from './shop-buy.mjs';
import {executeSell} from './shop-sell.mjs';
import {merchantsApi, migrateLists} from './merchant-lists.mjs';
import {importApi} from './shop-import.mjs';
import {merchantLinkApi} from './merchant-link.mjs';
import {installMerchantTokens, merchantTokenStatus} from './merchant-tokens.mjs';
import {installItemTips} from './item-tips.mjs';
import {migrateFolders} from './folder-nesting.mjs';
import {SOCKET, onSocket, gmHandlers, pollHandlers, POLL_HANDLER_CODE, requestGM, runConsent, coordinatorIsMe, isGM} from './socket.mjs';
import {firstLegacyImport, legacyShopsLive} from './legacy-import.mjs';
import {helpHtml} from './help.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {confirmDanger, guardDirty, infoDialog, helpDialog} from './ag-dialogs.mjs';
import {windowSize, bindTablist, bindRadioGroups, bindFolds, uiState} from './ag-html.mjs';
import {button, emptyState, focusKey, restoreFocus, refocusSoon, guardKeys, tip} from './ui-parts.mjs';

// Registers this module's Ashen Gate | Dock entry; nothing when the Dock is absent, and nothing while Utilities 0.48.x still runs Shops (dormant).
adoptDock(() => (legacyShopsLive() ? [] : DOCK_ENTRIES));

const {ApplicationV2} = foundry.applications.api;
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };
const permitted = () => isGM() || accessFor();
let windowInstance = null;
const appearanceOpener = () => { const m = game.modules.get('ashen-gate-manager'); const open = m?.active ? m.api?.appearance?.openMyAppearance : null; return typeof open === 'function' ? open : null; };

/* ---------- The Party Fund (optional partner) ---------- */
const PARTY_FUND_ID = 'ashen-gate-party-fund';
/** Ashen Gate | Party Fund's trade api (contract ag-party-fund-trade/1) when that module is active, else null. Shops work without it. */
export function partyFundTrade(g = globalThis.game) {
  try { const t = g?.modules?.get?.(PARTY_FUND_ID)?.active === true ? g.modules.get(PARTY_FUND_ID).api?.purse?.trade : null; return t?.contract === 'ag-party-fund-trade/1' ? t : null; } catch { return null; }
}
/** What the trade code asks of the party purse, answered by the Party Fund when it is there and by "no purse" when it is not. */
export const tradeContext = () => ({
  fundActor: () => { try { return partyFundTrade()?.actor?.() ?? null; } catch { return null; } },
  fundEnabled: () => { try { return partyFundTrade()?.isEnabled?.() === true; } catch { return false; } },
  purseVoteRequired: () => { try { return partyFundTrade()?.isVoteRequired?.() === true; } catch { return false; } },
  queuePurse: run => { const t = partyFundTrade(); return t?.queue ? t.queue(run) : run(); },
  logFund: entry => { const t = partyFundTrade(); return t?.log ? t.log(entry) : Promise.resolve(); },
  runConsent, requestGM, coordinatorIsMe, error,
  openTab: async tab => { if (!permitted()) throw Error('Merchants access is hidden by the GM.'); if (!windowInstance || !windowInstance.rendered) windowInstance = new MerchantsApp(); windowInstance.tab = tab; await windowInstance.render({force: true}); return windowInstance; }
});

/* ---------- GM Setup ---------- */
const box = (id, on, label, hint, extra = '') => `<div class="agm-setting"><label class="ag-field ag-field--inline"><input id="${id}" type="checkbox" data-setup-field ${on ? 'checked' : ''}${extra}>${E(label)}</label><p class="ag-field__hint agm-setting__hint">${E(hint)}</p></div>`;
function setupView() {
  const follows = electrumFollows(), fund = partyFundTrade() !== null;
  return `<section class="ag-card agm-card agm-setup"><h2>GM Setup</h2>${
    box('agm-access', game.settings.get(ID, 'playerAccessEnabled') === true, 'Player Access', 'Lets players open Merchants (from the Dock) and see the shops you show them. Native Actor ownership is not changed.')}<h3>Shopping</h3>${
    box('agm-shops-enabled', shopsOn(), 'Shops on for players', 'On (with Player Access): players get a Shops tab with the shops you present to them, and can buy. Off: players see no shops.')}${
    box('agm-shop-vote', shopVoteRequired(), 'Party must accept when a player spends the party purse', fund ? 'Any other player can deny, and no answer in 60 seconds cancels. You are never asked. Until you save GM Setup it follows the Party Fund\'s coin vote.' : 'Ashen Gate | Party Fund is not active, so shops cannot use the party purse and this has no effect yet.')}${
    box('agm-electrum', electrumOn(), 'Use electrum', follows === 'party-fund' ? 'Follows Ashen Gate | Party Fund → GM Setup → Use electrum while the Party Fund is active.' : follows === 'utilities' ? 'Follows Ashen Gate | Utilities → GM Setup → Use electrum while an older Utilities (up to 0.50.x) is active.' : 'Off: electrum (ep) is left out of shop prices, purses and change. A coin a shop already holds is left alone. Character sheets are not changed.', follows ? ' disabled' : '')}</section>`;
}
const footerHTML = app => {
  if (app.tab === 'shops') { const f = shopsFooter(app); if (f) return f; }
  if (app.tab === 'setup' && isGM()) return `<footer class="ag-footer agm-footer">${button('setup-cancel', 'Cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status" data-setup-status>${E(app.setupStatus ?? '')}</span>${button('save-access', 'Save Changes', {kind: 'primary'})}</footer>`;
  return '';
};
const windowTabs = () => [...(isGM() ? [['shops', 'Shops', 'fa-store', true]] : shopsVisible() ? [['shops', 'Shops', 'fa-store']] : []), ...(isGM() ? [['setup', 'GM Setup', 'fa-gears', true]] : [])];

class MerchantsApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {id: `${ID}-window`, classes: ['ag-app', 'ag-merchants', 'agm-window'], window: {title: 'Ashen Gate | Merchants', resizable: true, minimizable: true}, position: {width: 900, height: 690}};
  constructor(options = {}) {
    super({...options, position: {...windowSize(MerchantsApp.DEFAULT_OPTIONS.position), ...options.position}});
    this.setupStatus = ''; this.tab = 'shops'; this.shopSub = 'list'; this.shopSearch = ''; this.shopSort = 'location'; this.shopDraft = null; this.shopDirty = false; this.shopStatus = ''; this.playerShopSub = 'open'; this.listDraft = null; this.listDirty = false; this.listStatus = ''; this.shopImport = null;
    this.setupGuard = guardDirty({status: () => this.element?.querySelector?.('[data-setup-status]'), onChange: d => { this.setupStatus = d ? 'Unsaved changes' : ''; }});
    this.ui = uiState(ID);
  }
  async _renderHTML() {
    if (!permitted()) throw Error('Merchants is hidden for players.');
    const tabs = windowTabs();
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0]?.[0] ?? '';
    const body = this.tab === 'shops' ? (isGM() ? shopsView(this) : playerShopsView(this)) : this.tab === 'setup' && isGM() ? setupView()
      : emptyState(tabs.length ? 'Nothing to show here' : 'No shops are open', isGM() ? '' : 'Your GM has not shown you any shop.');
    const version = game.modules.get(ID)?.version ?? VERSION;
    const appearance = appearanceOpener() ? `<button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-open-appearance ${tip('Choose your Ashen Gate appearance')}><i class="fa-solid fa-palette" aria-hidden="true"></i> Appearance</button>` : '';
    const tabBar = tabs.map(([id, label, icon, gm]) => `<button type="button" role="tab" id="agm-tab-${id}" data-tab="${id}" aria-controls="agm-main-panel" aria-selected="${this.tab === id}" tabindex="${this.tab === id ? 0 : -1}" class="${[this.tab === id ? 'active' : '', gm ? 'ag-tab--gm' : ''].filter(Boolean).join(' ')}"><i class="fa-solid ${icon}" aria-hidden="true"></i>${E(label)}</button>`).join('');
    return `<div class="agm-root"><header class="ag-header agm-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Merchants</h1></div><div class="ag-header__meta">${appearance}<span class="ag-version">v${E(version)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div></header><nav class="ag-tabs ag-tabs--scroll agm-tabs" role="tablist" aria-label="Merchants sections">${tabBar}</nav><main class="agm-main" id="agm-main-panel" role="tabpanel" aria-labelledby="agm-tab-${this.tab}">${body}</main>${footerHTML(this)}</div>`;
  }
  _replaceHTML(html, content) {
    // Focus and the scroll position survive a re-render.
    const active = globalThis.document?.activeElement, key = active && content.contains?.(active) ? focusKey(active) : null, scroll = content.querySelector?.('.agm-main')?.scrollTop ?? 0;
    content.innerHTML = html; guardKeys(content); this.bind(content);
    const main = content.querySelector?.('.agm-main'); if (main && scroll) main.scrollTop = scroll;
    restoreFocus(content, key);
  }
  async selectTab(tab) { if (tab === this.tab) return; if (this.tab === 'setup' && !(await this.setupGuard.confirm())) return; this.tab = tab; this.setupStatus = ''; await this.render(); }
  /** Closing asks first when GM Setup, a shop or a merchant list has unsaved edits. */
  async close(options) {
    if (!options?.force) {
      if (!(await this.setupGuard.confirm())) return this;
      if (shopsDirty(this) && !(await confirmDanger('Your changes to the open shop or merchant list have not been saved.', {title: 'Discard unsaved changes?', yes: 'Discard changes', no: 'Keep editing'}))) return this;
    }
    return super.close(options);
  }
  bind(root) {
    const nav = root.querySelector('.agm-tabs');
    if (nav) { bindTablist(nav); for (const el of nav.querySelectorAll('[data-tab]')) el.addEventListener('click', () => { this.selectTab(el.dataset.tab).catch(error); }); }
    for (const list of root.querySelectorAll('.ag-tabs--sub')) bindTablist(list);
    for (const g of root.querySelectorAll('[role="radiogroup"]')) bindRadioGroups(g);
    bindFolds(root, this.ui);
    root.querySelector('[data-open-appearance]')?.addEventListener('click', () => { const open = appearanceOpener(); if (!open) return ui.notifications?.warn('General Manager is not active, so there are no appearance settings to open.'); Promise.resolve(open()).catch(error); });
    if (this.tab === 'setup' && isGM()) this.setupGuard?.watch(root.querySelector('.agm-setup'));
    bindShops(this, root, {error, render: () => this.render().catch(error)});
    bindPlayerShops(this, root, {render: () => this.render().catch(error)});
    for (const b of root.querySelectorAll('[data-action]')) b.addEventListener('click', () => this.handle(b.dataset.action, b, root).catch(error));
  }
  /** Every [data-action] button. When the action is done (a dialog confirmed or cancelled, the view re-rendered), focus goes back to the button. */
  async handle(action, b, root) {
    if (b.disabled) return; b.disabled = true; const keys = [focusKey(b)];
    try {
      if (await handleTrade(this, action, b, {render: () => this.render()})) return;
      if (await handleShops(this, action, b, {render: () => this.render(), root})) return;
      if (action === 'help') { await helpDialog('Merchants Help', helpHtml({gm: isGM()}), {root, start: isGM() ? ['<strong>Shops</strong>: make a shop, then fill its <strong>Items</strong> and <strong>Coins &amp; buying</strong>.', '<strong>Present…</strong> shows a shop to players; <strong>Stop showing</strong> hides it again.', 'Purchases can be paid from the Party Fund when it is on.'] : undefined}); return; }
      if (action === 'setup-cancel') { if (!isGM()) throw Error('GM only.'); this.setupGuard?.markClean(); this.setupStatus = ''; await this.render(); return; }
      if (action === 'save-access') { if (!isGM()) throw Error('GM only.'); await saveSetup(root); this.setupGuard?.markClean(); this.setupStatus = 'Saved'; await this.render(); return; }
    } finally { b.disabled = false; refocusSoon(root, keys); }
  }
}
async function saveSetup(root) {
  const set = (key, v) => game.settings.set(ID, key, v);
  await set('playerAccessEnabled', Boolean(root.querySelector('#agm-access')?.checked));
  const shopBox = root.querySelector('#agm-shops-enabled');
  if (shopBox && shopBox.checked !== shopsOn()) await set('shopsEnabled', shopBox.checked);
  const voteBox = root.querySelector('#agm-shop-vote');
  if (voteBox) await set('shopPurseVote', voteBox.checked ? 'on' : 'off');
  const epBox = root.querySelector('#agm-electrum');
  if (epBox && !epBox.disabled && epBox.checked !== electrumOn()) await set('electrumEnabled', epBox.checked);
}

function refreshWindows() {
  refreshShopWindows();
  if (!permitted() && !isGM()) { if (windowInstance?.rendered) windowInstance.close({force: true}).catch(error); }
  else if (windowInstance?.rendered) windowInstance.render().catch(error);
}
/** 0.4.0 GM only: the Merchants window on this shop's editor (for partners such as the Character Hub's NPC Shop tab). */
async function editShop(id) {
  if (!isGM()) throw Error('GM only.');
  if (!windowInstance || !windowInstance.rendered) windowInstance = new MerchantsApp();
  windowInstance.tab = 'shops';
  await editShopIn(windowInstance, id);
  await windowInstance.render({force: true});
  return windowInstance;
}
async function open() { if (!permitted()) throw Error('Merchants access is hidden by the GM.'); if (!windowInstance || !windowInstance.rendered) windowInstance = new MerchantsApp(); await windowInstance.render({force: true}); return windowInstance; }

Hooks.once('init', () => {
  // config:false, so Merchants never appears in Foundry's Configure Settings list; GM Setup is the editor.
  const reg = (key, name, type, def, extra = {}) => game.settings.register(ID, key, {name: `Merchants: ${name}`, scope: 'world', config: false, type, default: def, onChange: refreshWindows, ...extra});
  reg('playerAccessEnabled', 'Player Access', Boolean, false);
  reg('shopsEnabled', 'Shops for Players', Boolean, false);
  // '' = never saved, follows the Party Fund's coin vote; 'on'/'off' once the GM saves GM Setup.
  reg('shopPurseVote', 'Party Vote on Shop Purchases', String, '');
  reg('electrumEnabled', 'Use Electrum', Boolean, false, {onChange: on => { refreshWindows(); Hooks.callAll?.(`${ID}.electrumChanged`, on === true); }});
  reg('folderNesting', 'Folder Nesting', String, '', {onChange: undefined});
  reg('legacyImport', 'Copied From Utilities', Object, {}, {onChange: undefined});
});

Hooks.once('ready', () => {
  const m = game.modules.get(ID);
  if (legacyShopsLive()) {
    // Utilities (0.48.x) still runs its own Shops. Two would open every shop twice, so this module waits.
    m.api = {version: VERSION, contract: 'ag-merchants/0.1'}; // no open(): this module is waiting, so nothing should launch it
    if (isGM()) ui.notifications?.warn('Ashen Gate | Merchants is waiting: update Ashen Gate | Utilities to 0.49.0 or later, which hands the shops over to this module.', {permanent: true});
    console.warn(`[${ID}] Utilities still runs Shops; this module is inactive until Utilities is updated.`);
    return;
  }
  m.api = {
    version: VERSION, contract: 'ag-merchants/0.1', open,
    playerAccess: {contract: 'ag-player-access/1', getState: () => ({contract: 'ag-player-access/1', moduleId: ID, audience: 'player', playerAccessEnabled: game.settings.get(ID, 'playerAccessEnabled'), configurable: true}),
      setEnabled: async enabled => { if (!isGM()) throw Error('GM only.'); if (typeof enabled !== 'boolean') throw TypeError('Boolean required.'); await game.settings.set(ID, 'playerAccessEnabled', enabled); return m.api.playerAccess.getState(); }},
    shops: {...shopsApi(), edit: editShop, ...tradeApi(), ...importApi(), merchants: merchantsApi(), merchantTokens: {contract: 'ag-merchants-merchant-tokens/1', status: merchantTokenStatus, ...merchantLinkApi()}}
  };
  gmHandlers['shop-buy'] = async (msg, user) => executeBuy(msg, user);
  gmHandlers['shop-sell'] = async (msg, user) => executeSell(msg, user);
  Object.assign(pollHandlers, POLL_HANDLER_CODE, tradeSocketHandlers);
  game.socket?.on?.(SOCKET, (msg, senderId) => { void onSocket(msg, senderId).catch(error); });
  configureTrade(tradeContext());
  shopHooks(() => { if (windowInstance?.rendered && windowInstance.tab === 'shops' && isGM()) windowInstance.render().catch(error); }, () => windowInstance);
  tradeHooks(() => { if (windowInstance?.rendered && windowInstance.tab === 'shops') windowInstance.render().catch(error); });
  installMerchantTokens((ev, fn) => Hooks.on(ev, fn)); // Token HUD "Open shop" for the GM; a player's double-click on a linked token
  installItemTips();
  Hooks.on('updateUser', refreshWindows);
  Hooks.on(`${LEGACY_ID}.electrumChanged`, on => Hooks.callAll(`${ID}.electrumChanged`, on === true));
  Hooks.on('ashen-gate-party-fund.electrumChanged', on => Hooks.callAll(`${ID}.electrumChanged`, on === true));
  // One GM client writes. The first time only: copy what Utilities saved (shops, lists, logs, settings).
  if (isGM() && coordinatorIsMe()) {
    void firstLegacyImport().then(async r => { if (r && !r.nothing) { await syncPlayerView().catch(() => {}); ui.notifications?.info(`Merchants: copied ${r.summary} from Utilities.`); } }).catch(e => console.warn(`[${ID}] Could not copy from Utilities: ${e?.message ?? e}`));
    void migrateLists().catch(e => console.warn(`[${ID}] Could not update merchant lists: ${e?.message ?? e}`));
    void migrateFolders().catch(e => console.warn(`[${ID}] Could not file documents under Ashen Gate: ${e?.message ?? e}`));
  }
  console.info(`${ID} ${VERSION} initialized.`);
});
