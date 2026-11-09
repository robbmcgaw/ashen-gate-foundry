/**
 * DEPRECATED shim. The party stash, Award Gold, the purse and the electrum switch moved to Ashen Gate | Party Fund (Utilities 0.51.0,
 * Party Fund 0.3.0). Until partner modules and GM macros have switched over, Utilities keeps the old api groups `stash`, `embed`,
 * `currency`, `gold`, `awardGold` and `undoGoldAward` and forwards every call, at call time, to Party Fund's api. It holds no state, no
 * settings and no data of its own, and it is installed only while Party Fund is active.
 *
 * New code calls `game.modules.get('ashen-gate-party-fund').api` directly (stash, currency, gold, embed). Nothing in this repository
 * uses these groups any more: the Character Hub and Merchants read Party Fund first. This file can be deleted once older Hub and
 * Merchants versions are out of every world.
 */
export const FUND_ID = 'ashen-gate-party-fund';
export const SHIM_NOTE = 'Deprecated: use the Ashen Gate | Party Fund api. Utilities only forwards to it.';

/** Party Fund's api when that module is active, else null. Read at call time, never cached. */
export const fundApi = (g = globalThis.game) => { try { const m = g?.modules?.get?.(FUND_ID); return m?.active === true ? m.api ?? null : null; } catch { return null; } };
/** Is Party Fund active? (Its api may not be set yet when Utilities starts; every forwarded call looks it up when it is made.) */
export const fundActive = (g = globalThis.game) => { try { return g?.modules?.get?.(FUND_ID)?.active === true; } catch { return false; } };
const missing = () => Error('The party stash is Ashen Gate | Party Fund\'s now. Install and enable it (version 0.3.0 or later).');
/** A function that forwards to `api[group][name]`, or throws a clear message when Party Fund is missing, too old or waiting. */
const forward = (group, name, g) => (...args) => {
  const fn = fundApi(g)?.[group]?.[name];
  if (typeof fn !== 'function') throw missing();
  return fn(...args);
};
const forwardAll = (group, names, g) => Object.fromEntries(names.map(n => [n, forward(group, n, g)]));

/**
 * Installs the deprecated groups on Utilities' `api` object when Party Fund is active. Returns the names installed ([] otherwise).
 * `hooks` relays Party Fund's electrumChanged hook as Utilities' own, which older partners listen to.
 */
export function installPartyShim(api, {game = globalThis.game, hooks = globalThis.Hooks, moduleId = 'ashen-gate-utilities'} = {}) {
  if (!api || typeof api !== 'object' || !fundActive(game)) return [];
  const hook = `${moduleId}.electrumChanged`;
  api.stash = {contract: 'ag-utilities-stash/1', deprecated: true, note: SHIM_NOTE,
    ...forwardAll('stash', ['isEnabled', 'setEnabled', 'isVoteRequired', 'setVoteRequired', 'history', 'clearHistory', 'open', 'deposit', 'withdraw', 'deleteItem', 'listItems'], game)};
  api.embed = {contract: 'ag-utilities-embed/1', deprecated: true, note: SHIM_NOTE, modes: ['stash'],
    mount: (element, options = {}) => { const mount = fundApi(game)?.embed?.mount; if (typeof mount !== 'function') throw missing(); return mount(element, {...options, mode: 'stash'}); }};
  api.currency = {contract: 'ag-utilities-currency/1', deprecated: true, note: SHIM_NOTE, ...forwardAll('currency', ['electrumEnabled', 'setElectrumEnabled', 'coins'], game), hook};
  api.gold = {contract: 'ag-utilities-gold/1', deprecated: true, note: SHIM_NOTE, ...forwardAll('gold', ['award', 'undo', 'defaultRecipients', 'openDialog'], game)};
  api.awardGold = api.gold.award;
  api.undoGoldAward = api.gold.undo;
  try { hooks?.on?.('ashen-gate-party-fund.electrumChanged', on => hooks.callAll?.(hook, on === true)); } catch { /* no hooks: the relay is optional */ }
  return ['stash', 'embed', 'currency', 'gold', 'awardGold', 'undoGoldAward'];
}

/** What GM Setup says about Party Fund: null when it is active and holds the stash, else one sentence. */
export function fundNotice(g = globalThis.game) {
  let m = null;
  try { m = g?.modules?.get?.(FUND_ID) ?? null; } catch { m = null; }
  if (m?.active !== true) return 'The party stash, the purse and Award Gold are now their own module: Ashen Gate | Party Fund. Install and enable it to use them; nothing was deleted.';
  const api = m.api;
  if (api && typeof api.stash?.listItems === 'function') return null;
  if (api?.waiting === true) return null; // it is waiting for this very update; it takes over on the next reload
  return 'Ashen Gate | Party Fund is active but too old to hold the party stash: update it to 0.3.0 or later. Nothing was deleted.';
}
