/**
 * Ashen Gate | Dock entries (contract ag-dock/1). Combat Rolls registers its own entry, so it appears in the Dock without the Dock
 * naming it (the Dock's fallback table has no Combat Rolls row). The button opens the History window. The panel itself is hook-driven
 * and opens when a roll is made, so there is nothing else to launch. Everyone has a History of their own rolls (it is kept per browser),
 * so the entry is for the GM and for players and is not gated by Player Access. When the Dock is missing nothing happens.
 */
import {launcherEntry} from './ag-dock-register.mjs';
import {ID} from './constants.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'combat-rolls', moduleId: ID, label: 'Combat Rolls History', icon: 'fa-solid fa-clock-rotate-left', tooltip: 'Open your Combat Rolls history', group: 'run', order: 105, gmOrder: 45, audience: 'both', gating: 'none'}),
];
