/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

/** Appearance: opens My Appearance (Manager's api.appearance.openMyAppearance, any user). Not in the Dock's fallback table, so it appears only through this registration. */
const appearanceEntry = {
  ...launcherEntry({id: 'appearance', moduleId: 'ashen-gate-manager', label: 'My Appearance', icon: 'fa-solid fa-palette', tooltip: 'Open My Appearance', group: 'setup', order: 125, gmOrder: 125, audience: 'both', gating: 'none'}),
  open: async () => {
    const mod = globalThis.game?.modules?.get?.('ashen-gate-manager');
    if (!mod?.active || typeof mod.api?.appearance?.openMyAppearance !== 'function') return false;
    await mod.api.appearance.openMyAppearance();
    return true;
  },
};

export const DOCK_ENTRIES = [
  launcherEntry({id: 'manager', moduleId: 'ashen-gate-manager', label: 'General Manager', icon: 'fa-solid fa-book-skull', tooltip: 'Open General Manager', group: 'setup', order: 120, gmOrder: 120, audience: 'gm', gating: 'none'}),
  appearanceEntry,
];
