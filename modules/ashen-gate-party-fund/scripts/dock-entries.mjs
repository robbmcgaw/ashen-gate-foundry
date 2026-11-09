/**
 * Ashen Gate | Dock entry (contract ag-dock/1). The Party Fund registers its own entry, so it appears in the Dock without the Dock
 * naming it. It is the one party button: it opens the Party Fund window (purse, stash, history; Player Access applies). Nothing happens when the Dock is missing.
 */
import {launcherEntry} from './ag-dock-register.mjs';
import {ID} from './core.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'party-fund', moduleId: ID, label: 'Party Fund', icon: 'fa-solid fa-sack-dollar', tooltip: 'Open the Party Fund: purse, stash and history', group: 'run', order: 96, gmOrder: 43})
];
