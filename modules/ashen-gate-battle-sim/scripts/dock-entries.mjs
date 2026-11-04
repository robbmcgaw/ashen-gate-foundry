/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'battle-sim', moduleId: 'ashen-gate-battle-sim', label: 'Battle Sim', icon: 'fa-solid fa-chess-knight', tooltip: 'Open Battle Sim', group: 'run', order: 110, gmOrder: 70, audience: 'gm', gating: 'none'}),
];
