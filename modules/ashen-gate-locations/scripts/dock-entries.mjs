/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'codex', moduleId: 'ashen-gate-locations', label: 'Codex', icon: 'fa-solid fa-map-location-dot', tooltip: 'Open the Codex', group: 'run', order: 50, gmOrder: 30}),
];
