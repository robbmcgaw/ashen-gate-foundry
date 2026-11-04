/**
 * Ashen Gate | Dock entry (contract ag-dock/1). The Party Fund registers its own entry, so it appears in the Dock without the Dock
 * naming it. The button opens the Party Fund window (Player Access applies). Nothing happens when the Dock is missing.
 */
import {launcherEntry} from './ag-dock-register.mjs';
import {ID} from './core.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'party-fund', moduleId: ID, label: 'Party Fund', icon: 'fa-solid fa-sack-dollar', tooltip: 'Open the Party Fund: the shared purse', group: 'run', order: 96, gmOrder: 43})
];
