/**
 * "Use electrum". Ashen Gate | Utilities owns the world's electrum switch (its GM Setup, its `currency` api, and the Character Hub
 * follows it). While Utilities is active and offers that api, Merchants follows the same switch so the two never disagree.
 * Otherwise, while Ashen Gate | Party Fund is active and offers its trade api's `electrumEnabled`, Merchants follows the Party Fund's
 * switch (which itself follows Utilities). With neither, Merchants uses its own saved setting (default off). Nothing is copied
 * between them and nothing is written here.
 */
import {ID, LEGACY_ID} from './core.mjs';

const PARTY_FUND_ID = 'ashen-gate-party-fund';

export const ELECTRUM_SETTING = 'electrumEnabled';
/** Utilities' `currency.electrumEnabled` function when Utilities is active and has it, else null. */
export function utilitiesElectrum(g = globalThis.game) {
  try {
    const mod = g?.modules?.get?.(LEGACY_ID);
    const fn = mod?.active === true ? mod.api?.currency?.electrumEnabled : null;
    return typeof fn === 'function' ? fn : null;
  } catch { return null; }
}
/** The Party Fund's `purse.trade.electrumEnabled` function when that module is active and offers it, else null. */
export function partyFundElectrum(g = globalThis.game) {
  try {
    const mod = g?.modules?.get?.(PARTY_FUND_ID);
    const trade = mod?.active === true ? mod.api?.purse?.trade : null;
    return trade?.contract === 'ag-party-fund-trade/1' && typeof trade.electrumEnabled === 'function' ? trade.electrumEnabled : null;
  } catch { return null; }
}
/** True while Merchants takes the electrum switch from Utilities. */
export const electrumFollowsUtilities = (g = globalThis.game) => utilitiesElectrum(g) !== null;
/** Whose switch Merchants follows: 'utilities', 'party-fund', or null when it uses its own setting. */
export const electrumFollows = (g = globalThis.game) => (utilitiesElectrum(g) ? 'utilities' : partyFundElectrum(g) ? 'party-fund' : null);
/** Is electrum on? Utilities' switch while it is there, else the Party Fund's, else this module's own setting. Never throws. */
export function electrumOn(g = globalThis.game) {
  try { const fn = utilitiesElectrum(g) ?? partyFundElectrum(g); if (fn) return fn() === true; } catch { /* fall through to our own setting */ }
  try { return g.settings.get(ID, ELECTRUM_SETTING) === true; } catch { return false; }
}
