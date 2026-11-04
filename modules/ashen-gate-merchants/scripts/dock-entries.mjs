/**
 * Ashen Gate | Dock entry (contract ag-dock/1). Merchants registers its own entry, so it appears in the Dock without the Dock
 * naming it. The button opens the Merchants window (the player launcher rules apply: Player Access). Nothing happens when the Dock is missing.
 */
import {launcherEntry} from './ag-dock-register.mjs';
import {ID} from './core.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'merchants', moduleId: ID, label: 'Merchants', icon: 'fa-solid fa-store', tooltip: 'Open Merchants: shops', group: 'run', order: 95, gmOrder: 42})
];
