/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'headquarters', moduleId: 'ashen-gate-headquarters', label: 'Headquarters', icon: 'fa-solid fa-building', tooltip: 'Open Headquarters', group: 'prep', order: 60, gmOrder: 110}),
];
