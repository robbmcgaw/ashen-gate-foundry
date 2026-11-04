/**
 * Ashen Gate | Dock entries (contract ag-dock/1). This module registers its own dock entry, so it appears in the Dock without
 * the Dock naming it. The values match the Dock's built-in Ashen table; when the Dock is missing nothing happens (see ag-dock-register.mjs).
 */
import {launcherEntry} from './ag-dock-register.mjs';

export const DOCK_ENTRIES = [
  launcherEntry({id: 'manager', moduleId: 'ashen-gate-manager', label: 'Manager', icon: 'fa-solid fa-book-skull', tooltip: 'Open General Manager', group: 'setup', order: 120, gmOrder: 120, audience: 'gm', gating: 'none'}),
];
