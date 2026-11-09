/**
 * "Use electrum". The Party Fund owns the world's electrum switch (GM Setup > Use electrum, its `currency` api and the
 * `ashen-gate-party-fund.electrumChanged` hook; the Character Hub and Merchants follow it). Before the stash moved here it was
 * Ashen Gate | Utilities' switch and this module followed it; the saved value is copied once when the stash is adopted
 * (legacy-import.mjs) and Utilities is not asked any more.
 */
import {ID} from './core.mjs';

export const ELECTRUM_SETTING = 'electrumEnabled';
/** Is electrum on? This module's setting (default off). Never throws. */
export function electrumOn(g = globalThis.game) {
  try { return g.settings.get(ID, ELECTRUM_SETTING) === true; } catch { return false; }
}
