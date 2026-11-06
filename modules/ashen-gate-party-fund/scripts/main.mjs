/**
 * Ashen Gate | Party Fund. The party's shared purse (the coins of the party stash character), Deposit / Take / Change coins, the
 * GM's Adjust and Undo, and the fund log, moved out of Ashen Gate | Utilities. Independent module: it needs only dnd5e. Utilities
 * (the stash character), Merchants (shops that pay from the purse), the Dock, the Character Hub and General Manager are optional
 * and feature-detected. Settings and log live under this module's id; what Utilities saved is read, never changed (legacy-import.mjs).
 */
import {ID, VERSION, LEGACY_ID, COINS, escapeHTML as E} from './core.mjs';
import {electrumOn, electrumFollowsUtilities} from './electrum.mjs';
import {isGM, accessFor, fundActor, fundEnabled, purseVoteRequired, fundLog, clearFundLog, queuePurse, logFund} from './state.mjs';
import {fundBody, fundVisible, purseTotals, depositCoins, takeCoins, adjustPurse, undoPurseEntry, adjustPurseDialog, convertElectrum, undoElectrumConvert, convertElectrumDialog, openUtilities, executePurseDeposit, executePurseTake} from './fund.mjs';
import {exchange, quoteExchange, executeExchange, fundFee, FUND_FEE_MAX, FUND_SLOW, fundRequest, bindExchange} from './party-fund.mjs';
import {onSocket, SOCKET, gmHandlers, pollHandlers, POLL_HANDLER_CODE} from './socket.mjs';
import {mountEmbed, EMBED_MODES, refreshEmbeds} from './embed.mjs';
import {firstLegacyImport, previewLegacyImport, runLegacyImport, hasLegacyData, legacyFundLive} from './legacy-import.mjs';
import {helpHtml} from './help.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {confirmDialog, confirmDanger, guardDirty, infoDialog} from './ag-dialogs.mjs';
import {windowSize, bindTablist, bindRadioGroups, bindFolds, uiState} from './ag-html.mjs';
import {button, emptyState, focusKey, restoreFocus, refocusSoon, guardKeys, tip} from './ui-parts.mjs';

// Registers this module's Ashen Gate | Dock entry; nothing when the Dock is absent, and nothing while Utilities 0.48.x still runs the fund (dormant).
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
  const follows = electrumFollowsUtilities();
  return `<section class="ag-card agpf-card agpf-setup"><h2>GM Setup</h2>${
    box('agpf-access', game.settings.get(ID, 'playerAccessEnabled') === true, 'Player Access', 'Lets players open the Party Fund (from the Dock) and use the purse once it is on for them. Native Actor ownership is not changed.')}${
    box('agpf-fund-enabled', fundEnabled(), 'Party Fund on for players', 'Off: players can\'t see the purse or move coins in or out. You can always manage it.')}${
    box('agpf-purse-vote', purseVoteRequired(), 'Party must accept when a player takes coins out', 'On: any other player can deny, and no answer in 60 seconds cancels. Off: players take coins out freely. You are never voted on. Until you save GM Setup it follows the stash item vote in Utilities.')}${
    box('agpf-electrum', electrumOn(), 'Use electrum', follows ? 'Follows Ashen Gate | Utilities → GM Setup → Use electrum while Utilities is active.' : 'Off: electrum (ep) is left out of the party purse and coin Deposit/Take/Adjust. If the purse still holds electrum it stays visible (dimmed) until you convert it to silver or gold; nothing is converted without you confirming. Character sheets are not changed.', follows ? ' disabled' : '')}
    <h3>Coin exchange</h3><div class="agpf-setting"><label class="ag-field">Coin exchange fee (%)<input id="agpf-exchange-fee" type="number" min="0" max="${FUND_FEE_MAX}" step="1" inputmode="numeric" data-setup-field value="${E(fundFee())}"></label><p class="ag-field__hint agpf-setting__hint">Party Fund → Change coins. 0 (the default) means no fee; up to ${FUND_FEE_MAX} %, taken in the coin given, rounded up.</p></div></section>`;
}
function legacySection() {
  if (!isGM() || !hasLegacyData()) return '';
  return `<section class="ag-section agpf-legacy" aria-label="Utilities data"><div class="ag-section__head"><h3 class="ag-section__title">Utilities data</h3></div><p class="ag-field__hint">The Party Fund used to be part of Utilities. This copies its coin log into the Party Fund again, adding only what is missing. Utilities' data is not changed.</p>${button('fund-legacy-import', 'Copy from Utilities…', {kind: 'sm', ic: 'fa-clone'})}</section>`;
}
const footerHTML = app => app.tab === 'setup' && isGM()
  ? `<footer class="ag-footer agpf-footer">${button('setup-cancel', 'Cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status" data-setup-status>${E(app.setupStatus ?? '')}</span>${button('save-access', 'Save Changes', {kind: 'primary'})}</footer>` : '';
const windowTabs = () => [...(fundVisible() ? [['fund', 'Party Fund', 'fa-sack-dollar']] : []), ...(isGM() ? [['setup', 'GM Setup', 'fa-gears', true]] : [])];

class PartyFundApp extends ApplicationV2 {
  static DEFAULT_OPTIONS = {id: `${ID}-window`, classes: ['ag-app', 'ag-party-fund', 'agpf-window'], window: {title: 'Ashen Gate | Party Fund', resizable: true, minimizable: true}, position: {width: 760, height: 640}};
  constructor(options = {}) {
    super({...options, position: {...windowSize(PartyFundApp.DEFAULT_OPTIONS.position), ...options.position}});
    this.setupStatus = ''; this.tab = 'fund'; this.takeActorId = ''; this.fundAction = 'deposit'; this.purseCoin = 'gp'; this.purseAmount = ''; this.fund = {};
    this.setupGuard = guardDirty({status: () => this.element?.querySelector?.('[data-setup-status]'), onChange: d => { this.setupStatus = d ? 'Unsaved changes' : ''; }});
    this.ui = uiState(ID);
  }
  async _renderHTML() {
    if (!permitted()) throw Error('Party Fund is hidden for players.');
    const tabs = windowTabs();
    if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0]?.[0] ?? '';
    const body = this.tab === 'fund' ? `${fundBody(this)}${legacySection()}` : this.tab === 'setup' && isGM() ? setupView()
      : emptyState(tabs.length ? 'Nothing to show here' : 'The Party Fund is off', isGM() ? '' : 'Your GM has not switched the Party Fund on for players.');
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
    root.querySelector('#agpf-purse-actor')?.addEventListener('change', e => { this.takeActorId = e.target.value; this.render().catch(error); });
    root.querySelector('#agpf-purse-coin')?.addEventListener('change', e => { this.purseCoin = e.target.value; this.render().catch(error); });
    root.querySelector('#agpf-purse-amount')?.addEventListener('input', e => { this.purseAmount = e.target.value; });
    bindExchange(this, root);
    root.querySelector('[data-open-appearance]')?.addEventListener('click', () => { const open = appearanceOpener(); if (!open) return ui.notifications?.warn('General Manager is not active, so there are no appearance settings to open.'); Promise.resolve(open()).catch(error); });
    if (this.tab === 'setup' && isGM()) this.setupGuard?.watch(root.querySelector('.agpf-setup'));
    for (const b of root.querySelectorAll('[data-action]')) b.addEventListener('click', () => this.handle(b.dataset.action, b, root).catch(error));
  }
  /** Every [data-action] button. When the action is done (a dialog confirmed or cancelled, the view re-rendered), focus goes back to the button. */
  async handle(action, b, root) {
    if (b.disabled) return; b.disabled = true; const keys = [focusKey(b)];
    try {
      if (action === 'help') { await infoDialog('Party Fund Help', helpHtml({gm: isGM()})); return; }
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
      if (action === 'open-utilities') { await openUtilities(); return; }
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
        if (!await confirmDanger('Clear the whole fund log? The coins in the purse are not changed, but Undo is no longer possible for the cleared entries.', {title: 'Clear the log?', yes: 'Clear Log'})) return;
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
async function open() { if (!permitted()) throw Error('Party Fund access is hidden by the GM.'); if (!windowInstance || !windowInstance.rendered) windowInstance = new PartyFundApp(); await windowInstance.render({force: true}); return windowInstance; }

Hooks.once('init', () => {
  // config:false, so the Party Fund never appears in Foundry's Configure Settings list; GM Setup is the editor.
  const reg = (key, name, type, def, extra = {}) => game.settings.register(ID, key, {name: `Party Fund: ${name}`, scope: 'world', config: false, type, default: def, onChange: refreshWindows, ...extra});
  reg('playerAccessEnabled', 'Player Access', Boolean, false);
  reg('fundEnabled', 'Party Fund for Players', Boolean, false);
  // Coin take-out vote: '' = never saved (follows the stash item vote in Utilities); 'on'/'off' once saved.
  reg('purseVoteRequired', 'Party Purse Take-Out Vote', String, '');
  reg('exchangeFeePercent', 'Coin Exchange Fee', Number, 0);
  reg('electrumEnabled', 'Use Electrum', Boolean, false, {onChange: on => { refreshWindows(); Hooks.callAll?.(`${ID}.electrumChanged`, on === true); }});
  reg('fundLog', 'Fund Log', Array, []);
  reg('legacyImport', 'Copied From Utilities', Object, {});
});

Hooks.once('ready', () => {
  const m = game.modules.get(ID);
  if (legacyFundLive()) {
    // Utilities (0.48.x) still runs its own Party Fund. Two would double every coin move, so this module waits.
    m.api = {version: VERSION, contract: 'ag-party-fund/0.1'}; // no open(): this module is waiting, so nothing should launch it
    if (isGM()) ui.notifications?.warn('Ashen Gate | Party Fund is waiting: update Ashen Gate | Utilities to 0.49.0 or later, which hands the Party Fund over to this module.', {permanent: true});
    console.warn(`[${ID}] Utilities still runs the Party Fund; this module is inactive until Utilities is updated.`);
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
      totals: purseTotals, deposit: depositCoins, take: takeCoins, adjust: adjustPurse, undo: undoPurseEntry, openAdjust: adjustPurseDialog,
      convertElectrum, undoConvert: undoElectrumConvert, openConvert: convertElectrumDialog, log: () => structuredClone(fundLog()),
      /** What Ashen Gate | Merchants uses to let a shop pay from, or pay into, the purse. The caller applies the requesting user's own gate. */
      trade: {
        contract: 'ag-party-fund-trade/1',
        actor: () => (isGM() || (accessFor() && fundEnabled()) ? fundActor() : null),
        isEnabled: fundEnabled, isVoteRequired: purseVoteRequired, queue: queuePurse,
        /** Whether coins show electrum: Utilities' switch while it runs one, else this module's own. Merchants follows it. */
        electrumEnabled: () => electrumOn() === true,
        log: entry => { if (!isGM()) return Promise.reject(Error('GM only.')); return logFund(entry); }
      }
    },
    embed: {contract: 'ag-party-fund-embed/1', modes: [...EMBED_MODES], mount: mountEmbed},
    legacy: {contract: 'ag-party-fund-legacy/1', preview: () => { if (!isGM()) throw Error('GM only.'); return previewLegacyImport(); }, run: () => runLegacyImport()}
  };
  for (const [type, fn] of Object.entries({
    'purse-deposit': async (msg, user) => executePurseDeposit({actorId: String(msg.actorId ?? ''), coin: String(msg.coin ?? ''), amount: msg.amount}, user),
    'purse-take': async (msg, user) => executePurseTake({actorId: String(msg.actorId ?? ''), coin: String(msg.coin ?? ''), amount: msg.amount}, user),
    'fund-exchange': async (msg, user) => executeExchange(msg, user)
  })) gmHandlers[type] = fn;
  Object.assign(pollHandlers, POLL_HANDLER_CODE);
  game.socket?.on?.(SOCKET, (msg, senderId) => { void onSocket(msg, senderId).catch(error); });
  Hooks.on('updateUser', refreshWindows);
  Hooks.on(`${LEGACY_ID}.electrumChanged`, refreshWindows);
  Hooks.on('updateActor', doc => { if (doc?.id === fundActor()?.id) refreshWindows(); });
  // The first time only: copy what Utilities saved (settings and the coin log). One GM writes. Later copies are the GM's choice.
  if (isGM() && [...game.users].filter(u => u.active && u.isGM).sort((a, b) => a.id.localeCompare(b.id))[0]?.id === game.user.id) {
    void firstLegacyImport().then(r => { if (r && !r.nothing) ui.notifications?.info(`Party Fund: copied ${r.summary} from Utilities.`); }).catch(e => console.warn(`[${ID}] Could not copy from Utilities: ${e?.message ?? e}`));
  }
  console.info(`${ID} ${VERSION} initialized.`);
});
