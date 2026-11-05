/**
 * "Use electrum". Ashen Gate | Utilities owns the world's electrum switch (its GM Setup, its `currency` api, and the Character Hub
 * follows it). While Utilities is active and offers that api, the Party Fund follows the same switch so the two never disagree.
 * Without it, the Party Fund uses its own saved setting (default off). Nothing is copied between the two and nothing is written here.
 */
import {ID, LEGACY_ID} from './core.mjs';

export const ELECTRUM_SETTING = 'electrumEnabled';
/** Utilities' `currency.electrumEnabled` function when Utilities is active and has it, else null. */
export function utilitiesElectrum(g = globalThis.game) {
  try {
    const mod = g?.modules?.get?.(LEGACY_ID);
    const fn = mod?.active === true ? mod.api?.currency?.electrumEnabled : null;
    return typeof fn === 'function' ? fn : null;
  } catch { return null; }
}
/** True while the Party Fund takes the electrum switch from Utilities. */
export const electrumFollowsUtilities = (g = globalThis.game) => utilitiesElectrum(g) !== null;
/** Is electrum on? Utilities' switch while it is there, else this module's own setting. Never throws. */
export function electrumOn(g = globalThis.game) {
  try { const fn = utilitiesElectrum(g); if (fn) return fn() === true; } catch { /* fall through to our own setting */ }
  try { return g.settings.get(ID, ELECTRUM_SETTING) === true; } catch { return false; }
}
